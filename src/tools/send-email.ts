import { post } from '../graph-client.js';
import { toRecipients } from './recipients.js';

export async function sendEmail(params: {
  to: string[];
  subject: string;
  body: string;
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
    toRecipients: toRecipients(params.to),
  };

  if (params.cc?.length) {
    message.ccRecipients = toRecipients(params.cc);
  }
  if (params.bcc?.length) {
    message.bccRecipients = toRecipients(params.bcc);
  }

  await post('me/sendMail', { message, saveToSentItems: true });

  const toList = params.to.join(', ');
  return `Email sent successfully.\nTo: ${toList}\nSubject: ${params.subject}`;
}
