import { Inject, Injectable } from '@nestjs/common';
import { Database, type Transaction } from '../db/database';
import type { Actor } from '../models/actor';
import { canReadNotificationTask, createNotification, findRecipientAccounts, listNotifications, markNotificationsRead } from '../repositories/notifications.repository';

export async function notifyTaskRecipients(db: Transaction, taskId: string, ids: string[], kind: string, message: string) {
  const users = await findRecipientAccounts(db, ids);
  for (const user of users) {
    const prefs = user.notificationPrefs as Record<string, boolean>;
    if (!user.workspaceId || prefs[kind] === false || !await canReadNotificationTask(db, taskId, { ...user, workspaceId: user.workspaceId })) continue;
    await createNotification(db, taskId, user.id, kind, message);
  }
}

@Injectable()
export class NotificationsService {
  constructor(@Inject(Database) private readonly db: Database) {}

  notifications(actor: Actor) {
    return listNotifications(this.db, actor);
  }

  async read(actor: Actor, { id }: { id?: string }) {
    await markNotificationsRead(this.db, actor, id);
    return { saved: true };
  }
}
