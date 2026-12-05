import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { IssueType } from '@prisma/client';
import { z } from 'zod';
import { Database } from '../db/database';
import type { Actor } from '../models/actor';
import { requireProject, requireTask } from '../repositories/access.repository';
import { suggestProjectKey } from '../repositories/lists.repository';
import { taskFilters } from '../repositories/tasks.repository';
import { parse } from '../validators/common';
import { createTaskInput } from '../validators/task.input';
import { saveSchema, useSchema } from '../validators/templates.input';
import { TasksService } from './tasks.service';

const snapshot = (task: { title: string; description: string; issueType?: IssueType; priority: string; tags: string[]; estimatedMinutes: number | null }) => ({
  title: task.title,
  description: task.description,
  issueType: task.issueType === 'SUBTASK' ? 'TASK' : (task.issueType ?? 'TASK'),
  priority: task.priority,
  tags: task.tags,
  estimatedMinutes: task.estimatedMinutes,
});

@Injectable()
export class TemplatesService {
  constructor(@Inject(Database) private readonly db: Database, @Inject(TasksService) private readonly tasks: TasksService) {}

  templates(actor: Actor) {
    return this.db.template.findMany({
      where: { workspaceId: actor.workspaceId },
      orderBy: { createdAt: 'desc' },
      select: { id: true, name: true, kind: true, description: true, createdAt: true },
    });
  }

  async save(actor: Actor, input: z.infer<typeof saveSchema>) {
    if (actor.role !== 'OWNER') {
      throw new BadRequestException('Only the workspace owner can publish templates.');
    }
    const normalizedKind = input.kind === 'LIST' || input.kind === 'PROJECT' ? 'PROJECT' : 'ISSUE';
    if (normalizedKind === 'ISSUE') {
      const task = await requireTask(this.db, actor, input.sourceId, true);
      return this.db.template.create({
        data: {
          workspaceId: actor.workspaceId,
          kind: 'ISSUE',
          name: input.name,
          description: '',
          snapshot: snapshot(task),
        },
      });
    }
    const project = await requireProject(this.db, actor, input.sourceId, true);
    const tasks = await this.db.task.findMany({
      where: taskFilters(actor, { projectId: project.id, scope: 'active', sort: 'manual', offset: 0, limit: 100 }),
      orderBy: { createdAt: 'asc' },
      take: 101,
    });
    if (tasks.length > 100) throw new BadRequestException('A project template can contain up to 100 issues.');
    return this.db.template.create({
      data: {
        workspaceId: actor.workspaceId,
        kind: 'PROJECT',
        name: input.name,
        description: project.description,
        snapshot: tasks.map(snapshot),
      },
    });
  }

  use(actor: Actor, id: string, raw: z.infer<typeof useSchema>) {
    const { projectId, name, key: requestedKey } = raw;
    return this.db.$transaction(async tx => {
      const row = await tx.template.findFirst({ where: { id, workspaceId: actor.workspaceId } });
      if (!row) throw new NotFoundException('Template unavailable.');
      if (row.kind === 'TASK' || row.kind === 'ISSUE') {
        const task = await this.tasks.create(
          tx,
          actor,
          parse(createTaskInput, { ...(row.snapshot as object), ...(name ? { title: name } : {}), projectId }),
          'task.templated',
        );
        return { taskId: task.id };
      }
      const projectName = name ?? row.name;
      if (requestedKey) {
        const conflict = await tx.project.findFirst({ where: { workspaceId: actor.workspaceId, key: requestedKey } });
        if (conflict) throw new ConflictException(`Project key “${requestedKey}” is already in use.`);
      }
      const key = requestedKey ?? await suggestProjectKey(tx, actor.workspaceId, projectName);
      const project = await tx.project.create({
        data: {
          workspaceId: actor.workspaceId,
          name: projectName,
          key,
          description: row.description,
          access: actor.role === 'MEMBER' ? { create: { userId: actor.id, role: 'EDITOR' } } : undefined,
        },
      });
      for (const task of row.snapshot as object[]) {
        await this.tasks.create(tx, actor, parse(createTaskInput, { ...task, projectId: project.id }), 'task.templated');
      }
      return { projectId: project.id };
    }, { timeout: 15000 });
  }

  async delete(actor: Actor, id: string) {
    if (actor.role !== 'OWNER') throw new BadRequestException('Only the workspace owner can remove templates.');
    await this.db.template.deleteMany({ where: { id, workspaceId: actor.workspaceId } });
    return { saved: true };
  }
}
