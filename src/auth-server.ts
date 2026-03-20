/**
 * OAuth2 인증 콜백 서버
 * 토큰이 없거나 refresh_token 만료 시 최초 1회 실행하여 토큰을 발급받는다.
 *
 * 사용법: npm run auth-server
 * 브라우저에서 http://localhost:3333/auth 접속 → Microsoft 로그인 → 토큰 발급
 */
import 'dotenv/config';
import { createServer } from 'node:http';
import { writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

const PORT = 3333;
const REDIRECT_URI = `http://localhost:${PORT}/auth/callback`;
const TOKEN_PATH = join(homedir(), '.outlook-mcp-tokens.json');
const SCOPES = [
  'offline_access',
  'User.Read',
  'Mail.Read',
  'Mail.ReadWrite',
  'Mail.Send',
].join(' ');

const CLIENT_ID = process.env.MS_CLIENT_ID;
const CLIENT_SECRET = process.env.MS_CLIENT_SECRET;
const TENANT_ID = process.env.MS_TENANT_ID || 'common';

if (!CLIENT_ID || !CLIENT_SECRET) {
  console.error('Error: MS_CLIENT_ID와 MS_CLIENT_SECRET 환경변수를 .env에 설정하세요. (.env.example 참고)');
  process.exit(1);
}

const AUTH_URL =
  `https://login.microsoftonline.com/${TENANT_ID}/oauth2/v2.0/authorize?` +
  new URLSearchParams({
    client_id: CLIENT_ID,
    response_type: 'code',
    redirect_uri: REDIRECT_URI,
    scope: SCOPES,
    response_mode: 'query',
  }).toString();

const TOKEN_ENDPOINT = `https://login.microsoftonline.com/${TENANT_ID}/oauth2/v2.0/token`;

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://localhost:${PORT}`);

  if (url.pathname === '/auth') {
    // Microsoft 로그인 페이지로 리디렉트
    res.writeHead(302, { Location: AUTH_URL });
    res.end();
    return;
  }

  if (url.pathname === '/auth/callback') {
    const code = url.searchParams.get('code');
    const error = url.searchParams.get('error');

    if (error) {
      const desc = url.searchParams.get('error_description') || error;
      res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<h1>인증 실패</h1><p>${escapeHtml(desc)}</p>`);
      return;
    }

    if (!code) {
      res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<h1>인증 코드가 없습니다</h1>');
      return;
    }

    try {
      // Authorization code → Access token 교환
      const tokenRes = await fetch(TOKEN_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: CLIENT_ID!,
          client_secret: CLIENT_SECRET!,
          code,
          redirect_uri: REDIRECT_URI,
          grant_type: 'authorization_code',
        }).toString(),
      });

      if (!tokenRes.ok) {
        const err = await tokenRes.text();
        res.writeHead(500, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`<h1>토큰 발급 실패</h1><pre>${escapeHtml(err)}</pre>`);
        return;
      }

      const tokenData = await tokenRes.json();
      const tokens = {
        ...tokenData,
        expires_at: Date.now() + tokenData.expires_in * 1000,
      };

      await writeFile(TOKEN_PATH, JSON.stringify(tokens, null, 2), 'utf-8');

      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(
        `<h1>인증 완료!</h1>` +
        `<p>토큰이 <code>${TOKEN_PATH}</code>에 저장되었습니다.</p>` +
        `<p>이 창을 닫고 MCP 서버를 시작하세요.</p>`,
      );

      console.log(`\n✓ 토큰이 ${TOKEN_PATH}에 저장되었습니다.`);
      console.log('서버를 종료합니다...');

      // 응답 전송 후 서버 종료
      setTimeout(() => {
        server.close();
        process.exit(0);
      }, 1000);
    } catch (err: any) {
      res.writeHead(500, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<h1>오류 발생</h1><pre>${escapeHtml(err.message)}</pre>`);
    }
    return;
  }

  // 기타 경로 → /auth로 리디렉트
  res.writeHead(302, { Location: '/auth' });
  res.end();
});

server.listen(PORT, () => {
  console.log(`\nOutlook MCP 인증 서버가 시작되었습니다.`);
  console.log(`브라우저에서 다음 URL을 열어주세요:\n`);
  console.log(`  http://localhost:${PORT}/auth\n`);
});
