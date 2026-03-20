# CLAUDE.md

## 프로젝트

Outlook MCP 서버 — Microsoft Graph API를 통해 Outlook 이메일을 조회/검색/발송하는 MCP 서버.

## 명령어

```bash
npm install          # 의존성 설치
npm run build        # TypeScript 빌드
npm start            # 서버 실행 (dist/index.js)
npm run dev          # 개발 모드 (tsx)
npm run auth-server  # 최초 인증용 OAuth2 콜백 서버
```

## 아키텍처

```
src/
├── index.ts            # MCP 서버 + 7개 도구 등록
├── graph-client.ts     # Microsoft Graph API 클라이언트 (get/post/patch, 페이지네이션, 401 자동 갱신)
├── token-manager.ts    # OAuth2 토큰 관리 (저장/갱신/만료 판단)
├── auth-server.ts      # 최초 인증용 OAuth2 콜백 서버 (1회 실행)
└── tools/              # 도구당 1파일
    ├── list-emails.ts, search-emails.ts, read-email.ts, list-folders.ts
    ├── send-email.ts, draft-email.ts, mark-as-read.ts
    ├── recipients.ts   # 수신자 파싱 유틸
    └── format.ts       # 공통 포매팅 유틸
```

## 핵심 규칙

- **에러 → MCP 응답** — 모든 에러는 `{ isError: true }` 응답으로 반환, 프로세스 종료 금지
- **토큰 자동 갱신** — 만료 5분 전 자동 갱신, 401 시 강제 갱신 + 1회 재시도
- **HTML 새니타이징** — read-email에서 10단계 정제 (스크립트/스타일 제거, 프롬프트 인젝션 방지)
- **프로그레시브 검색** — search-emails에서 4단계 폴백 (combined → search → filter → recent)

## 환경 설정

`.env` 파일에 Azure App Registration 정보를 설정한다:
```
MS_CLIENT_ID=<Application (client) ID>
MS_CLIENT_SECRET=<Client secret VALUE>
MS_TENANT_ID=<Tenant ID (선택, 기본 "common")>
```

토큰은 `~/.outlook-mcp-tokens.json`에 자동 저장/갱신된다.

## 도구 추가 패턴

새 도구를 추가할 때:

1. `src/tools/{name}.ts` 생성 — `export async function(params): Promise<string>`
2. `src/index.ts`에 import + `server.registerTool()` 등록
3. Graph API 호출은 `graph-client.ts`의 `get`/`post`/`patch` 사용
4. 에러는 throw — index.ts의 try-catch가 MCP 응답으로 변환

## 인증 모듈

- `token-manager.ts` — `getAccessToken()`, `forceRefresh()`, 동시 갱신 방지
- `auth-server.ts` — 최초 1회 실행, OAuth2 code flow, 토큰 저장 후 자동 종료
- `graph-client.ts` — 401 응답 시 `forceRefresh()` 후 1회 재시도, 429 시 Retry-After 안내
