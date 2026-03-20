import { get, getPaginated, type GraphResponse } from '../graph-client.js';
import { resolveEndpoint } from './list-emails.js';
import { LIST_SELECT, formatEmail } from './format.js';

export interface SearchParams {
  query?: string;
  folder?: string;
  from?: string;
  to?: string;
  subject?: string;
  hasAttachments?: boolean;
  unreadOnly?: boolean;
  receivedAfter?: string;
  receivedBefore?: string;
  count?: number;
}

function normalizeDateParam(dateStr: string, isStart: boolean): string {
  // YYYY-MM-DD → ISO 8601 UTC
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return isStart ? `${dateStr}T00:00:00Z` : `${dateStr}T23:59:59Z`;
  }
  return dateStr;
}

function buildSearchKQL(params: SearchParams): string | null {
  const parts: string[] = [];
  if (params.query) parts.push(`"${params.query}"`);
  if (params.from) parts.push(`from:${params.from}`);
  if (params.to) parts.push(`to:${params.to}`);
  if (params.subject) parts.push(`subject:${params.subject}`);
  return parts.length > 0 ? `"${parts.join(' ')}"` : null;
}

function buildFilterParts(params: SearchParams): string | null {
  const filters: string[] = [];

  if (params.hasAttachments !== undefined) {
    filters.push(`hasAttachments eq ${params.hasAttachments}`);
  }
  if (params.unreadOnly) {
    filters.push('isRead eq false');
  }
  if (params.receivedAfter) {
    const date = normalizeDateParam(params.receivedAfter, true);
    filters.push(`receivedDateTime ge ${date}`);
  }
  if (params.receivedBefore) {
    const date = normalizeDateParam(params.receivedBefore, false);
    filters.push(`receivedDateTime le ${date}`);
  }

  return filters.length > 0 ? filters.join(' and ') : null;
}

async function trySearch(
  endpoint: string,
  queryParams: Record<string, string>,
  count: number,
): Promise<GraphResponse | null> {
  try {
    const response =
      count > 50
        ? await getPaginated(endpoint, queryParams, count)
        : await get(endpoint, { ...queryParams, $top: String(count) });

    if (response.value.length > 0) return response;
    return null;
  } catch (err: any) {
    // 네트워크 에러(status=0)는 폴백하지 않고 즉시 throw
    if (err.status === 0) throw err;
    return null;
  }
}

export async function searchEmails(params: SearchParams): Promise<string> {
  const folder = params.folder || 'inbox';
  const count = params.count || 10;
  const endpoint = await resolveEndpoint(folder);

  const search = buildSearchKQL(params);
  const filter = buildFilterParts(params);

  let response: GraphResponse | null = null;
  let strategy = 'combined';

  // 전략 1: 결합 검색 ($search + $filter)
  if (search && filter) {
    const queryParams: Record<string, string> = {
      $select: LIST_SELECT,
      $search: search,
      $filter: filter,
    };
    response = await trySearch(endpoint, queryParams, count);
    strategy = 'combined';
  }

  // 전략 2: 텍스트만 $search
  if (!response && search) {
    const queryParams: Record<string, string> = {
      $select: LIST_SELECT,
      $search: search,
    };
    response = await trySearch(endpoint, queryParams, count);
    strategy = 'search-only';
  }

  // 전략 3: 필터만 $filter
  if (!response && filter) {
    const queryParams: Record<string, string> = {
      $select: LIST_SELECT,
      $filter: filter,
      $orderby: 'receivedDateTime desc',
    };
    response = await trySearch(endpoint, queryParams, count);
    strategy = 'filter-only';
  }

  // 전략 4: 최종 폴백 — 최근 이메일
  if (!response) {
    const queryParams: Record<string, string> = {
      $select: LIST_SELECT,
      $orderby: 'receivedDateTime desc',
    };
    response =
      count > 50
        ? await getPaginated(endpoint, queryParams, count)
        : await get(endpoint, { ...queryParams, $top: String(count) });
    strategy = 'fallback (recent emails)';
  }

  if (response.value.length === 0) {
    return `No emails found matching your search criteria.\n(Search used ${strategy} strategy)`;
  }

  const lines = response.value.map((email, i) => formatEmail(email, i + 1));
  return `Found ${response.value.length} emails matching your search criteria:\n(Search used ${strategy} strategy)\n\n${lines.join('\n\n')}`;
}
