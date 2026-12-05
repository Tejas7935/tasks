import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { Database } from '../db/database';
import type { Actor } from '../models/actor';
import { requireTask } from '../repositories/access.repository';
import { activity } from '../repositories/activity.repository';
import { localDate, reminderAt } from '../utils/dates';
import { recurrenceSchema, reminderSchema } from '../validators/schedule.input';

@Injectable()
export class ScheduleService {
  constructor(@Inject(Database) private readonly db: Database) {}

  reminder(actor: Actor, id: string, raw: z.infer<typeof reminderSchema>) {
    const { at, frequency, endsOn } = raw;
    const nextAt = reminderAt(at, actor.timezone);
    if (nextAt <= new Date()) throw new BadRequestException('Choose a future reminder time.');
    const endsAt = endsOn ? reminderAt(endsOn + 'T23:59', actor.timezone) : null;
    if (endsAt && endsAt < nextAt) throw new BadRequestException('End date must be on or after the first reminder.');
    return this.db.$transaction(async tx => {
      const task = await requireTask(tx, actor, id);
      if (task.draft || task.archivedAt) throw new BadRequestException('Publish or restore the task before scheduling.');
      const reminder = await tx.reminder.create({ data: { taskId: id, userId: actor.id, nextAt, frequency, endsAt, timezone: actor.timezone, wallTime: at, anchorDay: Number(at.slice(8, 10)) } });
      await activity(tx, id, actor.id, 'reminder.added');
      return reminder;
    });
  }

  async removeReminder(actor: Actor, id: string, reminderId: string) {
    return this.db.$transaction(async tx => {
      await requireTask(tx, actor, id);
      const changed = await tx.reminder.deleteMany({ where: { id: reminderId, taskId: id, userId: actor.id } });
      if (changed.count) await activity(tx, id, actor.id, 'reminder.removed');
      return { saved: true };
    });
  }

  removeRecurrence(actor: Actor, id: string) {
    return this.recurrence(actor, id, null);
  }

  recurrence(actor: Actor, id: string, raw: z.infer<typeof recurrenceSchema>) {
    const rule = raw;
    if (rule && (rule.nextOn < localDate(new Date(), actor.timezone) || (rule.endsOn && rule.endsOn < rule.nextOn))) {
      throw new BadRequestException('Choose valid recurrence dates.');
    }
    return this.db.$transaction(async tx => {
      const task = await requireTask(tx, actor, id, true);
      if (task.draft || task.archivedAt) throw new BadRequestException('Publish or restore the task before scheduling.');
      if (!rule) {
        const changed = await tx.recurrence.deleteMany({ where: { taskId: id } });
        if (changed.count) await activity(tx, id, actor.id, 'recurrence.removed');
      } else {
        const data = { ...rule, anchorDay: Number(rule.nextOn.slice(8, 10)) };
        await tx.recurrence.upsert({ where: { taskId: id }, create: { taskId: id, ...data }, update: data });
        await activity(tx, id, actor.id, 'recurrence.updated', { frequency: rule.frequency, nextOn: rule.nextOn });
      }
      return { saved: true };
    });
  }
}
