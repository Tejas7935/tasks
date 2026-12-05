import type { Prisma } from '@prisma/client';
import type { Transaction } from '../db/database';
import { person } from '../models/actor';

export function activity(db: Transaction, taskId: string, actorId: string | null, type: string, details: Prisma.InputJsonObject = {}) {
  return db.activity.create({ data: { taskId, actorId, type, details } });
}

export async function listActivity(db: Transaction, id: string, offset: number) {
  const items = await db.activity.findMany({
    where: { taskId: id }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], include: { actor: { select: person } }, skip: offset, take: 51,
  });
  return { items: items.slice(0, 50), next: items.length > 50 ? offset + 50 : null };
}
