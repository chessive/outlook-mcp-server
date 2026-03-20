import { post } from '../graph-client.js';
import { toRecipients } from './recipients.js';

export async function draftEmail(params: {
  subject: string;
  body: string;
  to?: string[];
  cc?: string[];
  bcc?: string[];
  isHtml?: boolean;
}): Promise<string> {
  const message: Record<string, any> = {
    subject: params.subject,
    body: {
      contentType: params.isHtml ? 'HTML' : 'Text',
      content: params.body,
    },
  };

  if (params.to?.length) {
    message.toRecipients = toRecipients(params.to);
  }
  if (params.cc?.length) {
    message.ccRecipients = toRecipients(params.cc);
  }
  if (params.bcc?.length) {
    message.bccRecipients = toRecipients(params.bcc);
  }

  const result = await post('me/messages', message);

  return `Draft saved successfully.\nSubject: ${params.subject}\nDraft ID: ${result.id}`;
}
