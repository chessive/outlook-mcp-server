import { patch } from '../graph-client.js';

export async function markAsRead(
  id: string,
  isRead: boolean = true,
): Promise<string> {
  await patch(`me/messages/${encodeURIComponent(id)}`, { isRead });

  const status = isRead ? '읽음' : '안읽음';
  return `Email marked as ${status}.\nID: ${id}`;
}
