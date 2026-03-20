export const LIST_SELECT =
  'id,subject,from,toRecipients,ccRecipients,receivedDateTime,bodyPreview,hasAttachments,importance,isRead';

export function formatEmail(email: any, index: number): string {
  const date = new Date(email.receivedDateTime);
  const dateStr = date.toISOString().replace('T', ' ').substring(0, 16);
  const fromName = email.from?.emailAddress?.name || '';
  const fromAddr = email.from?.emailAddress?.address || '';
  const unread = email.isRead === false ? '[UNREAD] ' : '';

  return `${index}. ${unread}${dateStr} - From: ${fromName} (${fromAddr})\n   Subject: ${email.subject || '(제목 없음)'}\n   ID: ${email.id}`;
}
