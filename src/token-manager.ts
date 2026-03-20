import { readFile, writeFile, unlink } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

const TOKEN_PATH = join(homedir(), '.outlook-mcp-tokens.json');
const REFRESH_MARGIN_MS = 300_000; // 5분 여유

interface TokenData {
  token_type: string;
  scope: string;
  expires_in: number;
  ext_expires_in: number;
  access_token: string;
  refresh_token: string;
  expires_at: number; // ms timestamp
}

let cachedTokens: TokenData | null = null;
let refreshPromise: Promise<TokenData> | null = null;

async function loadTokens(): Promise<TokenData> {
  if (cachedTokens) return cachedTokens;

  try {
    const raw = await readFile(TOKEN_PATH, 'utf-8');
    cachedTokens = JSON.parse(raw) as TokenData;
    return cachedTokens;
  } catch {
    throw new Error(
      '토큰 파일을 찾을 수 없습니다. `npm run auth-server`로 인증을 먼저 진행해주세요.'
    );
  }
}

function isExpired(tokens: TokenData): boolean {
  return tokens.expires_at < Date.now() + REFRESH_MARGIN_MS;
}

async function refreshToken(tokens: TokenData): Promise<TokenData> {
  const clientId = process.env.MS_CLIENT_ID;
  const clientSecret = process.env.MS_CLIENT_SECRET;
  const tenantId = process.env.MS_TENANT_ID || 'common';

  if (!clientId || !clientSecret) {
    throw new Error(
      'MS_CLIENT_ID 또는 MS_CLIENT_SECRET 환경변수가 설정되지 않았습니다. .env 파일을 확인하세요.'
    );
  }

  const url = `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`;
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: tokens.refresh_token,
    grant_type: 'refresh_token',
  });

  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
  } catch (err: any) {
    throw new Error(
      `토큰 갱신 중 네트워크 오류: Microsoft 인증 서버에 연결할 수 없습니다. (${err.message || err})`
    );
  }

  if (!res.ok) {
    cachedTokens = null;
    // 토큰 파일 삭제 → 다음 호출 시 인증 안내 반환
    await unlink(TOKEN_PATH).catch(() => {});
    throw new Error(
      `토큰 갱신 실패 (${res.status}). \`npm run auth-server\`로 재인증이 필요합니다.`
    );
  }

  const data = (await res.json()) as Omit<TokenData, 'expires_at'> & { expires_in: number };
  const newTokens: TokenData = {
    ...data,
    expires_at: Date.now() + data.expires_in * 1000,
  };

  cachedTokens = newTokens;
  await writeFile(TOKEN_PATH, JSON.stringify(newTokens, null, 2), 'utf-8');
  return newTokens;
}

export async function getAccessToken(): Promise<string> {
  let tokens = await loadTokens();

  if (isExpired(tokens)) {
    // 동시성 보호: 갱신 중이면 동일 Promise 반환
    if (!refreshPromise) {
      refreshPromise = refreshToken(tokens).finally(() => {
        refreshPromise = null;
      });
    }
    tokens = await refreshPromise;
  }

  return tokens.access_token;
}

/** 401 응답 시 강제로 토큰을 갱신한다 */
export async function forceRefresh(): Promise<string> {
  const tokens = await loadTokens();
  if (!refreshPromise) {
    refreshPromise = refreshToken(tokens).finally(() => {
      refreshPromise = null;
    });
  }
  const newTokens = await refreshPromise;
  return newTokens.access_token;
}
