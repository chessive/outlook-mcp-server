import 'dotenv/config';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import * as z from 'zod/v4';

import { listEmails } from './tools/list-emails.js';
import { searchEmails } from './tools/search-emails.js';
import { readEmail } from './tools/read-email.js';
import { listFolders } from './tools/list-folders.js';
import { sendEmail } from './tools/send-email.js';
import { draftEmail } from './tools/draft-email.js';
import { markAsRead } from './tools/mark-as-read.js';

const server = new McpServer({
  name: 'outlook-mcp',
  version: '1.0.0',
});

// --- list-emails ---
server.registerTool('list-emails', {
  description:
    'Lists recent emails from your Outlook mailbox, sorted by date (newest first). ' +
    'Returns subject, sender, date, read/unread status, and email ID for each message. ' +
    'Use the returned email ID with read-email to get the full content. ' +
    'For filtering by sender, date, or keyword, use search-emails instead.',
  inputSchema: z.object({
    folder: z
      .string()
      .optional()
      .describe(
        'Folder to list emails from. Options: "inbox" (default), "sent", "drafts", "deleted", "junk", "archive", "all" (entire mailbox), or a custom folder name',
      ),
    count: z
      .number()
      .optional()
      .describe('Number of emails to retrieve (default: 10). Supports any number via automatic pagination'),
  }),
}, async ({ folder, count }) => {
  try {
    const text = await listEmails(folder, count);
    return { content: [{ type: 'text' as const, text }] };
  } catch (err: any) {
    return { content: [{ type: 'text' as const, text: `Error: ${err.message}` }], isError: true };
  }
});

// --- search-emails ---
server.registerTool('search-emails', {
  description:
    'Search emails with various filters. Combines keyword search, sender/recipient filters, date ranges, and more. ' +
    'Returns the same format as list-emails (subject, sender, date, ID). ' +
    'Use the returned email ID with read-email to get the full content. ' +
    'If no filters are provided, behaves like list-emails (returns recent emails).',
  inputSchema: z.object({
    query: z.string().optional().describe('Full-text search keyword matching body and subject'),
    folder: z
      .string()
      .optional()
      .describe('Folder to search in (default: "inbox"). Same options as list-emails'),
    from: z.string().optional().describe('Filter by sender name or email address'),
    to: z.string().optional().describe('Filter by recipient name or email address'),
    subject: z.string().optional().describe('Filter by subject keyword'),
    hasAttachments: z.boolean().optional().describe('Filter emails with/without attachments'),
    unreadOnly: z.boolean().optional().describe('Only return unread emails'),
    receivedAfter: z
      .string()
      .optional()
      .describe('Only emails after this date. ISO 8601 UTC (e.g. "2026-03-15T15:00:00Z") or YYYY-MM-DD'),
    receivedBefore: z
      .string()
      .optional()
      .describe('Only emails before this date. ISO 8601 UTC (e.g. "2026-03-22T14:59:59Z") or YYYY-MM-DD'),
    count: z.number().optional().describe('Max number of results (default: 10)'),
  }),
}, async (params) => {
  try {
    const text = await searchEmails(params);
    return { content: [{ type: 'text' as const, text }] };
  } catch (err: any) {
    return { content: [{ type: 'text' as const, text: `Error: ${err.message}` }], isError: true };
  }
});

// --- read-email ---
server.registerTool('read-email', {
  description:
    'Read the full content of a specific email. Returns sender, date, subject, recipients, and the full body text. ' +
    'HTML emails are automatically converted to clean text. ' +
    'The email ID can be obtained from list-emails or search-emails results.',
  inputSchema: z.object({
    id: z.string().describe('Email ID obtained from list-emails or search-emails results'),
  }),
}, async ({ id }) => {
  try {
    const text = await readEmail(id);
    return { content: [{ type: 'text' as const, text }] };
  } catch (err: any) {
    return { content: [{ type: 'text' as const, text: `Error: ${err.message}` }], isError: true };
  }
});

// --- list-folders ---
server.registerTool('list-folders', {
  description:
    'List all mail folders with item counts and hierarchy. ' +
    'Useful for discovering available folder names before using list-emails or search-emails with a specific folder. ' +
    'Shows folder display name and total email count for each folder.',
  inputSchema: z.object({
    includeChildren: z
      .boolean()
      .optional()
      .describe('Include nested child folders up to 2 levels deep (default: true)'),
  }),
}, async ({ includeChildren }) => {
  try {
    const text = await listFolders(includeChildren);
    return { content: [{ type: 'text' as const, text }] };
  } catch (err: any) {
    return { content: [{ type: 'text' as const, text: `Error: ${err.message}` }], isError: true };
  }
});

// --- send-email ---
server.registerTool('send-email', {
  description:
    'Send an email from your Outlook account. ' +
    'Composes and sends immediately. The sent email is saved to the Sent Items folder. ' +
    'For composing without sending, use draft-email instead.',
  inputSchema: z.object({
    to: z
      .array(z.string())
      .describe('Recipient email addresses. Supports "name <email>" or plain email format'),
    subject: z.string().describe('Email subject line'),
    body: z.string().describe('Email body content'),
    cc: z
      .array(z.string())
      .optional()
      .describe('CC recipient email addresses'),
    bcc: z
      .array(z.string())
      .optional()
      .describe('BCC recipient email addresses'),
    isHtml: z
      .boolean()
      .optional()
      .describe('Send as HTML email (default: false, sends as plain text)'),
  }),
}, async (params) => {
  try {
    const text = await sendEmail(params);
    return { content: [{ type: 'text' as const, text }] };
  } catch (err: any) {
    return { content: [{ type: 'text' as const, text: `Error: ${err.message}` }], isError: true };
  }
});

// --- draft-email ---
server.registerTool('draft-email', {
  description:
    'Create a draft email without sending it. The draft is saved to the Drafts folder. ' +
    'Useful for composing emails that need review before sending. ' +
    'Returns the draft ID which can be used to find it later.',
  inputSchema: z.object({
    subject: z.string().describe('Email subject line'),
    body: z.string().describe('Email body content'),
    to: z
      .array(z.string())
      .optional()
      .describe('Recipient email addresses (can be added later in Outlook)'),
    cc: z
      .array(z.string())
      .optional()
      .describe('CC recipient email addresses'),
    bcc: z
      .array(z.string())
      .optional()
      .describe('BCC recipient email addresses'),
    isHtml: z
      .boolean()
      .optional()
      .describe('Create as HTML email (default: false, plain text)'),
  }),
}, async (params) => {
  try {
    const text = await draftEmail(params);
    return { content: [{ type: 'text' as const, text }] };
  } catch (err: any) {
    return { content: [{ type: 'text' as const, text: `Error: ${err.message}` }], isError: true };
  }
});

// --- mark-as-read ---
server.registerTool('mark-as-read', {
  description:
    'Change the read/unread status of an email. ' +
    'The email ID can be obtained from list-emails or search-emails results.',
  inputSchema: z.object({
    id: z.string().describe('Email ID obtained from list-emails or search-emails results'),
    isRead: z
      .boolean()
      .optional()
      .describe('Set to true for read, false for unread (default: true)'),
  }),
}, async ({ id, isRead }) => {
  try {
    const text = await markAsRead(id, isRead);
    return { content: [{ type: 'text' as const, text }] };
  } catch (err: any) {
    return { content: [{ type: 'text' as const, text: `Error: ${err.message}` }], isError: true };
  }
});

// Start server
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error('Failed to start MCP server:', err);
  process.exit(1);
});
