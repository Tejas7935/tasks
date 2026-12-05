import { Inject, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { Database } from '../db/database';
import type { Actor } from '../models/actor';
import { requireTask } from '../repositories/access.repository';
import { listActivity } from '../repositories/activity.repository';
import { timelineSchema } from '../validators/activity.input';

@Injectable()
export class ActivityService {
  constructor(@Inject(Database) private readonly db: Database) {}

  async timeline(actor: Actor, id: string, raw: z.infer<typeof timelineSchema>) {
    const { offset } = raw;
    await requireTask(this.db, actor, id);
    return listActivity(this.db, id, offset);
  }
}
