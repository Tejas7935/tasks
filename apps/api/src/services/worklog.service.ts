import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import { Database } from '../db/database';
import { person, type Actor } from '../models/actor';
import { projectScope, requireTask, taskScope } from '../repositories/access.repository';
import { activity } from '../repositories/activity.repository';
import { localDate, offsetDate, startOfWeek } from '../utils/dates';
import { timesheetQueryInput, worklogInput } from '../validators/task.input';

@Injectable()
export class WorklogService {
  constructor(@Inject(Database) private readonly db: Database) {}

  async list(actor: Actor, taskId: string) {
    await requireTask(this.db, actor, taskId);
    return this.db.worklog.findMany({
      where: { taskId },
      orderBy: [{ loggedOn: 'desc' }, { createdAt: 'desc' }],
      include: { user: { select: person } },
    });
  }

  async add(actor: Actor, taskId: string, input: z.infer<typeof worklogInput>) {
    const loggedOn = input.loggedOn ?? localDate(new Date(), actor.timezone);
    return this.db.$transaction(async tx => {
      const task = await requireTask(tx, actor, taskId, true);
      if (task.archivedAt) throw new BadRequestException('Restore the issue before logging time.');
      const entry = await tx.worklog.create({
        data: {
          taskId,
          userId: actor.id,
          loggedOn,
          minutes: input.minutes,
          note: input.note ?? '',
        },
        include: { user: { select: person } },
      });
      const total = await tx.worklog.aggregate({ where: { taskId }, _sum: { minutes: true } });
      await tx.task.update({ where: { id: taskId }, data: { actualMinutes: total._sum.minutes ?? 0 } });
      await activity(tx, taskId, actor.id, 'worklog.added', { minutes: input.minutes, loggedOn });
      return entry;
    });
  }

  async remove(actor: Actor, taskId: string, worklogId: string) {
    return this.db.$transaction(async tx => {
      await requireTask(tx, actor, taskId);
      const existing = await tx.worklog.findFirst({ where: { id: worklogId, taskId } });
      if (!existing) throw new NotFoundException('Worklog entry not found.');
      if (actor.role !== 'OWNER' && existing.userId !== actor.id) {
        throw new ForbiddenException('You can only delete your own worklogs.');
      }
      await tx.worklog.delete({ where: { id: worklogId } });
      const total = await tx.worklog.aggregate({ where: { taskId }, _sum: { minutes: true } });
      await tx.task.update({ where: { id: taskId }, data: { actualMinutes: total._sum.minutes ?? 0 } });
      await activity(tx, taskId, actor.id, 'worklog.removed', { minutes: existing.minutes, loggedOn: existing.loggedOn });
      return { removed: true };
    });
  }

  async timesheet(actor: Actor, query: z.infer<typeof timesheetQueryInput>) {
    const today = localDate(new Date(), actor.timezone);
    const startDate = query.startDate ?? startOfWeek(today);
    const endDate = query.endDate ?? offsetDate(startDate, 6);
    if (endDate < startDate) throw new BadRequestException('End date must be on or after start date.');

    const days: string[] = [];
    for (let cursor = startDate; cursor <= endDate && days.length < 31; cursor = offsetDate(cursor, 1)) {
      days.push(cursor);
    }

    const logs = await this.db.worklog.findMany({
      where: {
        loggedOn: { gte: startDate, lte: days[days.length - 1] ?? endDate },
        ...(query.userId ? { userId: query.userId } : {}),
        task: {
          ...taskScope(actor),
          archivedAt: null,
          ...(query.projectId ? { projectId: query.projectId, project: { ...projectScope(actor), archivedAt: null } } : {}),
        },
      },
      include: {
        user: { select: person },
        task: {
          select: {
            id: true,
            issueKey: true,
            issueType: true,
            title: true,
            project: { select: { id: true, name: true, key: true, color: true } },
          },
        },
      },
      orderBy: [{ loggedOn: 'asc' }, { createdAt: 'asc' }],
    });

    const grouped = new Map<string, {
      user: typeof logs[number]['user'];
      task: typeof logs[number]['task'];
      totalMinutes: number;
      daily: Record<string, number>;
      items: { id: string; loggedOn: string; minutes: number; note: string }[];
    }>();

    const totalsByDay: Record<string, number> = Object.fromEntries(days.map(d => [d, 0]));
    let grandTotalMinutes = 0;

    for (const log of logs) {
      const key = `${log.userId}:${log.taskId}`;
      const row = grouped.get(key) ?? {
        user: log.user,
        task: log.task,
        totalMinutes: 0,
        daily: {},
        items: [],
      };
      row.totalMinutes += log.minutes;
      row.daily[log.loggedOn] = (row.daily[log.loggedOn] ?? 0) + log.minutes;
      row.items.push({ id: log.id, loggedOn: log.loggedOn, minutes: log.minutes, note: log.note });
      grouped.set(key, row);

      totalsByDay[log.loggedOn] = (totalsByDay[log.loggedOn] ?? 0) + log.minutes;
      grandTotalMinutes += log.minutes;
    }

    return {
      startDate,
      endDate: days[days.length - 1] ?? endDate,
      today,
      days,
      entries: [...grouped.values()].sort((a, b) => b.totalMinutes - a.totalMinutes || a.task.issueKey.localeCompare(b.task.issueKey)),
      totalsByDay,
      grandTotalMinutes,
    };
  }
}
