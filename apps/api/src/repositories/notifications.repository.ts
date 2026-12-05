import type { Transaction } from '../db/database';
import type { Actor } from '../models/actor';
import { taskScope } from './access.repository';

function notificationScope(actor: Actor) {
  return { userId: actor.id, task: taskScope(actor) };
}

export async function listNotifications(db: Transaction, actor: Actor) {
  const where = notificationScope(actor);
  const [items, unread] = await Promise.all([
    db.notification.findMany({ where, take: 100, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] }),
    db.notification.count({ where: { ...where, readAt: null } }),
  ]);
  return { items, unread };
}

export function markNotificationsRead(db: Transaction, actor: Actor, id?: string) {
  return db.notification.updateMany({ where: { ...notificationScope(actor), id, readAt: null }, data: { readAt: new Date() } });
}

export function findRecipientAccounts(db: Transaction, ids: string[]) {
  return db.user.findMany({ where: { id: { in: [...new Set(ids)] } } });
}

export async function canReadNotificationTask(db: Transaction, taskId: string, actor: Actor) {
  return !!await db.task.count({ where: { id: taskId, ...taskScope(actor) } });
}

export function createNotification(db: Transaction, taskId: string, userId: string, kind: string, message: string) {
  return db.notification.create({ data: { taskId, userId, kind, message } });
}
