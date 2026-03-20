import { get } from '../graph-client.js';

const DETAIL_SELECT =
  'id,subject,from,toRecipients,ccRecipients,bccRecipients,receivedDateTime,body,hasAttachments,importance,isRead';

/** HTML → 안전한 텍스트 변환 (프롬프트 인젝션 방지) */
function sanitizeHtml(html: string): string {
  let text = html;

  // 1. script/style 태그 및 내용 제거
  text = text.replace(/<script[\s\S]*?<\/script>/gi, '');
  text = text.replace(/<style[\s\S]*?<\/style>/gi, '');

  // 2. HTML 주석 제거
  text = text.replace(/<!--[\s\S]*?-->/g, '');

  // 3. 숨겨진 콘텐츠 제거 (display:none, visibility:hidden, opacity:0, font-size:0/1px)
  // 태그명을 캡처하여 동일 태그의 닫기까지 매칭 (중첩 태그 우회 방지)
  text = text.replace(/<(\w+)[^>]+style\s*=\s*["'][^"']*(?:display\s*:\s*none|visibility\s*:\s*hidden|opacity\s*:\s*0(?:\.0+)?|font-size\s*:\s*[01](?:px)?)[^"']*["'][^>]*>[\s\S]*?<\/\1>/gi, '');

  // 3b. 투명 텍스트 제거 (white-on-white 등: color가 배경과 동일하여 보이지 않는 텍스트)
  text = text.replace(/<(\w+)[^>]+style\s*=\s*["'][^"']*color\s*:\s*(?:white|#fff(?:fff)?|rgb\(\s*255\s*,\s*255\s*,\s*255\s*\))[^"']*["'][^>]*>[\s\S]*?<\/\1>/gi, '');

  // 4. javascript:/data: URL이 포함된 태그 제거
  text = text.replace(/<[^>]+(?:href|src)\s*=\s*["'](?:javascript|data):[^"']*["'][^>]*>/gi, '');

  // 5. 안전한 링크를 마크다운으로 변환
  text = text.replace(
    /<a\s+[^>]*href\s*=\s*["'](https?:\/\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi,
    (_, url, linkText) => {
      const cleanText = linkText.replace(/<[^>]+>/g, '').trim();
      return cleanText ? `[${cleanText}](${url})` : url;
    },
  );

  // 6. <br>, <p>, <div>, <li>, <tr> → 줄바꿈
  text = text.replace(/<br\s*\/?>/gi, '\n');
  text = text.replace(/<\/(?:p|div|tr|li|h[1-6])>/gi, '\n');
  text = text.replace(/<(?:p|div|tr|li|h[1-6])[^>]*>/gi, '\n');

  // 7. 나머지 HTML 태그 제거
  text = text.replace(/<[^>]+>/g, '');

  // 8. HTML 엔티티 디코딩
  text = text
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x([0-9A-Fa-f]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)));

  // 9. 보이지 않는 유니코드 문자 필터링 (zero-width spaces 등)
  text = text.replace(/[\u200B\u200C\u200D\u2060\uFEFF\u00AD]/g, '');

  // 10. 연속 빈줄 정리
  text = text.replace(/\n{3,}/g, '\n\n');

  return text.trim();
}

function formatRecipients(recipients: any[] | undefined): string {
  if (!recipients || recipients.length === 0) return '';
  return recipients
    .map((r: any) => {
      const name = r.emailAddress?.name || '';
      const addr = r.emailAddress?.address || '';
      return name ? `${name} (${addr})` : addr;
    })
    .join(', ');
}

export async function readEmail(id: string): Promise<string> {
  // 단일 메시지 조회: Graph API는 value 배열이 아닌 직접 객체를 반환
  const email = await get(`me/messages/${encodeURIComponent(id)}`, {
    $select: DETAIL_SELECT,
  }) as any;

  const date = new Date(email.receivedDateTime);
  const dateStr = date.toISOString().replace('T', ' ').substring(0, 16);
  const fromName = email.from?.emailAddress?.name || '';
  const fromAddr = email.from?.emailAddress?.address || '';

  const body =
    email.body?.contentType?.toLowerCase() === 'html'
      ? sanitizeHtml(email.body.content || '')
      : email.body?.content || '';

  const lines: string[] = [
    `Email from: ${fromName} (${fromAddr})`,
    `Date: ${dateStr}`,
    `Subject: ${email.subject || '(제목 없음)'}`,
  ];

  const to = formatRecipients(email.toRecipients);
  if (to) lines.push(`To: ${to}`);

  const cc = formatRecipients(email.ccRecipients);
  if (cc) lines.push(`Cc: ${cc}`);

  const bcc = formatRecipients(email.bccRecipients);
  if (bcc) lines.push(`Bcc: ${bcc}`);

  if (email.hasAttachments) lines.push('Attachments: Yes');

  lines.push('---');
  lines.push(body);

  return lines.join('\n');
}
