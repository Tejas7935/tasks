import type { Transaction } from '../db/database';
import { person } from '../models/actor';

export const publicFile = { id: true, fileName: true, mimeType: true, size: true, createdAt: true, commentId: true, uploader: { select: person } } as const;

export async function listComments(db: Transaction, id: string, offset: number) {
  const items = await db.comment.findMany({
    where: { taskId: id, deletedAt: null }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], skip: offset, take: 51,
    include: { author: { select: person }, files: { where: { readyAt: { not: null }, removedAt: null }, select: publicFile } },
  });
  return { items: items.slice(0, 50), next: items.length > 50 ? offset + 50 : null };
}

export function listAttachments(db: Transaction, id: string) {
  return db.attachment.findMany({
    where: { taskId: id, removedAt: null, readyAt: { not: null } }, select: publicFile, orderBy: { createdAt: 'desc' },
  });
}

export function lockAttachment(db: Transaction, fileId: string) {
  return db.$queryRaw`SELECT "id" FROM "Attachment" WHERE "id" = ${fileId} FOR UPDATE`;
}
