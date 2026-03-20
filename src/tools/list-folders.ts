import { get } from '../graph-client.js';

interface Folder {
  id: string;
  displayName: string;
  totalItemCount: number;
  childFolderCount: number;
}

async function getChildFolders(
  parentId: string,
  depth: number,
  maxDepth: number,
): Promise<string[]> {
  if (depth >= maxDepth) return [];

  const res = await get(`me/mailFolders/${parentId}/childFolders`, {
    $select: 'id,displayName,totalItemCount,childFolderCount',
  });

  const lines: string[] = [];
  const indent = '  '.repeat(depth + 1);

  for (const folder of res.value as Folder[]) {
    lines.push(`${indent}${folder.displayName} - ${folder.totalItemCount} items`);

    if (folder.childFolderCount > 0 && depth + 1 < maxDepth) {
      const children = await getChildFolders(folder.id, depth + 1, maxDepth);
      lines.push(...children);
    }
  }

  return lines;
}

export async function listFolders(includeChildren: boolean = true): Promise<string> {
  const res = await get('me/mailFolders', {
    $select: 'id,displayName,totalItemCount,childFolderCount',
    $top: '50',
  });

  const maxDepth = includeChildren ? 2 : 0;
  const lines: string[] = ['Folder Hierarchy:', ''];

  for (const folder of res.value as Folder[]) {
    lines.push(`${folder.displayName} - ${folder.totalItemCount} items`);

    if (includeChildren && folder.childFolderCount > 0) {
      const children = await getChildFolders(folder.id, 0, maxDepth);
      lines.push(...children);
    }
  }

  return lines.join('\n');
}
