import { get, getPaginated, type GraphResponse } from '../graph-client.js';
import { LIST_SELECT, formatEmail } from './format.js';

const FOLDER_MAP: Record<string, string> = {
  all: 'me/messages',
  inbox: 'me/mailFolders/inbox/messages',
  sent: 'me/mailFolders/sentItems/messages',
  drafts: 'me/mailFolders/drafts/messages',
  deleted: 'me/mailFolders/deletedItems/messages',
  junk: 'me/mailFolders/junkemail/messages',
  archive: 'me/mailFolders/archive/messages',
};

export async function resolveEndpoint(folder: string): Promise<string> {
  const key = folder.toLowerCase();
  if (FOLDER_MAP[key]) return FOLDER_MAP[key];

  // 커스텀 폴더명: 영숫자, 공백, 한글, 일반 기호만 허용 (OData 인젝션 방지)
  const sanitized = folder.replace(/[^a-zA-Z0-9가-힣ㄱ-ㅎㅏ-ㅣ\s\-_().]/g, '');
  if (!sanitized) {
    throw new Error(`유효하지 않은 폴더명입니다: '${folder}'`);
  }

  // 커스텀 폴더명 → Graph API로 ID 조회
  const res = await get('me/mailFolders', {
    $filter: `displayName eq '${sanitized.replace(/'/g, "''")}'`,
    $select: 'id,displayName',
  });

  if (res.value.length === 0) {
    throw new Error(`폴더 '${folder}'을(를) 찾을 수 없습니다.`);
  }

  return `me/mailFolders/${res.value[0].id}/messages`;
}

export async function listEmails(
  folder: string = 'inbox',
  count: number = 10,
): Promise<string> {
  const endpoint = await resolveEndpoint(folder);
  const params: Record<string, string> = {
    $select: LIST_SELECT,
    $orderby: 'receivedDateTime desc',
  };

  let response: GraphResponse;
  if (count > 50) {
    response = await getPaginated(endpoint, params, count);
  } else {
    response = await get(endpoint, { ...params, $top: String(count) });
  }

  if (response.value.length === 0) {
    return `No emails found in ${folder}.`;
  }

  const lines = response.value.map((email, i) => formatEmail(email, i + 1));
  return `Found ${response.value.length} emails in ${folder}:\n\n${lines.join('\n\n')}`;
}
