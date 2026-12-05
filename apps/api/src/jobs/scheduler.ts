import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { Database } from '../db/database';
import { projectScope, taskScope } from '../repositories/access.repository';
import { activity } from '../repositories/activity.repository';
import { notifyTaskRecipients } from '../services/notifications.service';
import { Storage } from '../services/storage.service';
import { TasksService } from '../services/tasks.service';
import { localDate, nextDate, offsetDate, reminderAt } from '../utils/dates';
import { createTaskInput } from '../validators/task.input';

@Injectable()
export class Scheduler implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(Scheduler.name);
  private timer?: ReturnType<typeof setInterval>;
  private running = false;

  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(TasksService) private readonly tasks: TasksService,
    @Inject(Storage) private readonly storage: Storage,
  ) {}

  onModuleInit() {
    if (process.env.DISABLE_SCHEDULER === 'true') return;
    this.timer = setInterval(() => void this.run(), 30000);
    void this.run();
  }

  onModuleDestroy() { clearInterval(this.timer); }

  async run(now = new Date()) {
    if (this.running) return;
    this.running = true;
    try {
      await this.reminders(now);
      await this.recurring(now);
      await this.due(now);
      await this.cleanup(now);
    } catch (error) {
      this.log.error(error);
    } finally {
      this.running = false;
    }
  }

  private async reminders(now: Date) {
    const rows = await this.db.reminder.findMany({
      where: { nextAt: { lte: now }, task: { archivedAt: null, draft: false } }, take: 100,
      include: { task: { select: { title: true } } }, orderBy: { nextAt: 'asc' },
    });
    for (const reminder of rows) {
      const oldAt = reminder.nextAt!;
      let wallTime = reminder.wallTime;
      let nextAt: Date | null = null;
      if (reminder.frequency && wallTime) {
        do {
          wallTime = nextDate(wallTime.slice(0, 10), reminder.frequency, reminder.anchorDay ?? undefined) + wallTime.slice(10);
          nextAt = reminderAt(wallTime, reminder.timezone);
        } while (nextAt <= now);
        if (reminder.endsAt && nextAt > reminder.endsAt) nextAt = null;
      }
      await this.db.$transaction(async tx => {
        const claimed = await tx.reminder.updateMany({ where: { id: reminder.id, nextAt: oldAt }, data: { nextAt, wallTime } });
        if (!claimed.count) return;
        await notifyTaskRecipients(tx, reminder.taskId, [reminder.userId], 'reminder', `Reminder for “${reminder.task.title}”`);
      });
    }
  }

  private async recurring(now: Date) {
    const rows = await this.db.recurrence.findMany({
      where: { nextOn: { lte: offsetDate(now.toISOString().slice(0, 10), 1) }, task: { archivedAt: null, draft: false } },
      orderBy: { nextOn: 'asc' }, take: 100,
      include: { task: { include: { creator: true, project: true } } },
    });
    for (const rule of rows) {
      const source = rule.task;
      const workspaceId = source.creator.workspaceId;
      if (!workspaceId || source.project.archivedAt) continue;
      if (rule.nextOn > localDate(now, source.creator.timezone)) continue;
      const next = nextDate(rule.nextOn, rule.frequency, rule.anchorDay ?? undefined);
      await this.db.$transaction(async tx => {
        const match = { taskId: source.id, nextOn: rule.nextOn };
        const claimed = rule.endsOn && next > rule.endsOn ? await tx.recurrence.deleteMany({ where: match })
          : await tx.recurrence.updateMany({ where: match, data: { nextOn: next } });
        if (!claimed.count) return;
        const days = source.startDate && source.dueDate ? Math.round((Date.parse(source.dueDate) - Date.parse(source.startDate)) / 86400000) : null;
        const actor = { ...source.creator, workspaceId };
        const accessible = await tx.project.findFirst({
          where: { ...projectScope(actor, true), archivedAt: null, id: source.projectId },
          select: { id: true },
        });
        if (!accessible) return;
        const copy = await this.tasks.create(tx, actor, createTaskInput.parse({
          title: source.title,
          description: source.description,
          issueType: source.issueType === 'SUBTASK' ? 'TASK' : source.issueType,
          priority: source.priority,
          tags: source.tags,
          projectId: accessible.id,
          epicId: source.epicId ?? undefined,
          assigneeId: source.assigneeId,
          estimatedMinutes: source.estimatedMinutes,
          startDate: source.startDate ? days === null ? rule.nextOn : offsetDate(rule.nextOn, -days) : null,
          dueDate: source.dueDate ? rule.nextOn : null,
        }), 'task.recurred');
        await activity(tx, source.id, null, 'recurrence.generated', { date: rule.nextOn, taskId: copy.id });
      });
    }
  }

  private async due(now: Date) {
    if (process.env.DISABLE_DUE_NOTIFICATIONS === 'true') return;
    const users = await this.db.user.findMany();
    for (const user of users) {
      const workspaceId = user.workspaceId;
      if (!workspaceId) continue;
      const today = localDate(now, user.timezone);
      const prefs = user.notificationPrefs as Record<string, boolean>;
      const rows = await this.db.task.findMany({
        where: {
          AND: [taskScope({ ...user, workspaceId }), { archivedAt: null, draft: false, status: { isComplete: false }, dueDate: { lte: offsetDate(today, 1) } },
            { OR: [{ assigneeId: user.id }, { assigneeId: null, creatorId: user.id }] }],
        },
        select: { id: true, title: true, dueDate: true },
      });
      const notifications = rows.flatMap(task => {
        const kind = task.dueDate! < today ? 'overdue' : 'due';
        if (prefs[kind] === false) return [];
        return [{ userId: user.id, taskId: task.id, kind, message: kind === 'due' ? `“${task.title}” is due soon` : `“${task.title}” is overdue`,
          dedupeKey: [user.id, task.id, kind, task.dueDate, kind === 'overdue' ? today : ''].join(':') }];
      });
      if (notifications.length) await this.db.notification.createMany({ data: notifications, skipDuplicates: true });
    }
  }

  private async cleanup(now: Date) {
    if (!this.storage.bucket) return;
    const hourAgo = new Date(now.getTime() - 3600000);
    const files = await this.db.attachment.findMany({
      where: { cleanedAt: null, createdAt: { lt: hourAgo } }, take: 100,
    });
    for (const file of files) {
      try {
        await this.storage.remove('pending/' + file.objectKey);
        if (!file.readyAt || file.removedAt) await this.storage.remove(file.objectKey);
        await this.db.attachment.updateMany({ where: { id: file.id, removedAt: file.removedAt, readyAt: file.readyAt }, data: { cleanedAt: now } });
      } catch (error) {
        this.log.warn(error);
      }
    }
  }
}
