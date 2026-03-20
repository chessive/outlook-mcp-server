import { getAccessToken, forceRefresh } from './token-manager.js';

const BASE_URL = 'https://graph.microsoft.com/v1.0/';

export interface GraphResponse {
  value: any[];
  '@odata.nextLink'?: string;
}

class GraphError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = 'GraphError';
  }
}

async function handleErrorResponse(res: Response): Promise<never> {
  let detail = '';
  try {
    const body = await res.json();
    detail = body?.error?.message || JSON.stringify(body);
  } catch {
    detail = res.statusText;
  }

  switch (res.status) {
    case 403:
      throw new GraphError(403, `권한이 부족합니다. 필요한 스코프를 확인하세요: ${detail}`);
    case 429: {
      const retryAfter = res.headers.get('Retry-After') || '알 수 없음';
      throw new GraphError(429, `요청 제한 초과. ${retryAfter}초 후 다시 시도하세요.`);
    }
    case 404:
      throw new GraphError(404, `리소스를 찾을 수 없습니다: ${detail}`);
    default:
      throw new GraphError(res.status, `Graph API 오류 (${res.status}): ${detail}`);
  }
}

async function fetchWithAuth(
  url: string,
  token: string,
  options?: { method?: string; body?: string },
): Promise<Response> {
  try {
    return await fetch(url, {
      method: options?.method || 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: options?.body,
    });
  } catch (err: any) {
    throw new GraphError(
      0,
      `네트워크 오류: Microsoft Graph API에 연결할 수 없습니다. (${err.message || err})`,
    );
  }
}

export async function get(
  endpoint: string,
  params?: Record<string, string>,
): Promise<GraphResponse> {
  const url = new URL(endpoint, BASE_URL);
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      url.searchParams.set(key, value);
    }
  }

  let token = await getAccessToken();
  let res = await fetchWithAuth(url.toString(), token);

  // 401 → 토큰 갱신 후 1회 재시도
  if (res.status === 401) {
    token = await forceRefresh();
    res = await fetchWithAuth(url.toString(), token);
  }

  if (!res.ok) {
    await handleErrorResponse(res);
  }

  return res.json() as Promise<GraphResponse>;
}

export async function getPaginated(
  endpoint: string,
  params: Record<string, string>,
  maxCount: number,
): Promise<GraphResponse> {
  const allItems: any[] = [];

  // 첫 페이지 요청
  let response = await get(endpoint, {
    ...params,
    $top: String(Math.min(maxCount, 50)),
  });
  allItems.push(...response.value);

  // @odata.nextLink로 추가 페이지 수집
  while (response['@odata.nextLink'] && allItems.length < maxCount) {
    let token = await getAccessToken();
    let res = await fetchWithAuth(response['@odata.nextLink'], token);

    // 후속 페이지에서도 401 시 토큰 갱신 후 1회 재시도
    if (res.status === 401) {
      token = await forceRefresh();
      res = await fetchWithAuth(response['@odata.nextLink'], token);
    }

    if (!res.ok) {
      // 페이지네이션 중 기타 에러는 수집된 결과만 반환
      break;
    }

    response = (await res.json()) as GraphResponse;
    allItems.push(...response.value);
  }

  return { value: allItems.slice(0, maxCount) };
}

async function mutate(
  method: 'POST' | 'PATCH',
  endpoint: string,
  body: Record<string, any>,
): Promise<any> {
  const url = new URL(endpoint, BASE_URL);
  const payload = JSON.stringify(body);

  let token = await getAccessToken();
  let res = await fetchWithAuth(url.toString(), token, { method, body: payload });

  if (res.status === 401) {
    token = await forceRefresh();
    res = await fetchWithAuth(url.toString(), token, { method, body: payload });
  }

  if (!res.ok) {
    await handleErrorResponse(res);
  }

  // 202 Accepted (sendMail) 등은 body가 없을 수 있음
  const text = await res.text();
  return text ? JSON.parse(text) : {};
}

export function post(endpoint: string, body: Record<string, any>): Promise<any> {
  return mutate('POST', endpoint, body);
}

export function patch(endpoint: string, body: Record<string, any>): Promise<any> {
  return mutate('PATCH', endpoint, body);
}
