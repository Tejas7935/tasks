import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { StatusCategory } from '@prisma/client';
import { z } from 'zod';
import { Database, type Transaction } from '../db/database';
import type { Actor } from '../models/actor';
import { lockWorkflow, migrateStatusTasks } from '../repositories/workflow.repository';
import {
  createStatusSchema,
  createWorkflowSchema,
  defaultStatusSchema,
  orderStatusesSchema,
  transitionInputSchema,
  updateStatusSchema,
  updateTransitionSchema,
  updateWorkflowSchema,
  workflowPresets,
} from '../validators/workflow.input';

function normalizeCategory(category: StatusCategory | undefined, isComplete: boolean): StatusCategory {
  if (isComplete) return 'DONE';
  if (category === 'DONE') return 'DONE';
  return category ?? 'IN_PROGRESS';
}

@Injectable()
export class WorkflowService {
  constructor(@Inject(Database) private readonly db: Database) {}

  private async resolveTargetWorkflow(db: Transaction, actor: Actor, workflowId?: string) {
    const wf = workflowId
      ? await db.workflow.findFirst({ where: { id: workflowId, workspaceId: actor.workspaceId } })
      : await db.workflow.findFirst({ where: { workspaceId: actor.workspaceId, isDefault: true } });
    if (!wf) throw new NotFoundException('Workflow not found.');
    return wf;
  }

  async createStatus(actor: Actor, input: z.infer<typeof createStatusSchema>) {
    const workspaceId = actor.workspaceId;
    const { workflowId, category, ...rest } = input;
    return this.db.$transaction(async tx => {
      await lockWorkflow(tx);
      const wf = await this.resolveTargetWorkflow(tx, actor, workflowId);
      const effectiveCategory = normalizeCategory(category, rest.isComplete);
      const effectiveComplete = effectiveCategory === 'DONE' || rest.isComplete;
      const last = await tx.workflowStatus.aggregate({
        where: { workflowId: wf.id },
        _max: { position: true },
      });
      try {
        return await tx.workflowStatus.create({
          data: {
            ...rest,
            category: effectiveCategory,
            isComplete: effectiveComplete,
            workspaceId,
            workflowId: wf.id,
            nameKey: rest.name.toLowerCase(),
            position: (last._max.position ?? -1) + 1,
          },
        });
      } catch (err: unknown) {
        if ((err as { code?: string })?.code === 'P2002') {
          throw new ConflictException(`Status “${rest.name}” already exists in this workflow.`);
        }
        throw err;
      }
    });
  }

  orderStatuses(actor: Actor, body: z.infer<typeof orderStatusesSchema>) {
    const { ids, workflowId } = body;
    return this.db.$transaction(async tx => {
      await lockWorkflow(tx);
      const wf = await this.resolveTargetWorkflow(tx, actor, workflowId);
      const active = await tx.workflowStatus.findMany({
        where: { workflowId: wf.id, archivedAt: null },
        select: { id: true },
      });
      const selected = new Set(ids);
      if (ids.length !== selected.size || active.length !== selected.size || active.some(status => !selected.has(status.id))) {
        throw new BadRequestException('Include every active status in this workflow.');
      }
      await Promise.all(ids.map((id, position) => tx.workflowStatus.update({ where: { id }, data: { position } })));
      return { saved: true };
    });
  }

  async defaultStatus(actor: Actor, body: z.infer<typeof defaultStatusSchema>) {
    const { statusId, workflowId } = body;
    return this.db.$transaction(async tx => {
      await lockWorkflow(tx);
      const wf = await this.resolveTargetWorkflow(tx, actor, workflowId);
      const status = await tx.workflowStatus.findFirst({
        where: { id: statusId, workflowId: wf.id, archivedAt: null },
      });
      if (!status) throw new BadRequestException('Choose an active workflow status from this workflow.');
      await tx.workflow.update({ where: { id: wf.id }, data: { defaultStatusId: status.id } });
      if (wf.isDefault) {
        await tx.workspace.update({ where: { id: actor.workspaceId }, data: { defaultStatusId: status.id } });
      }
      return { saved: true };
    });
  }

  async impact(actor: Actor, id: string) {
    const status = await this.db.workflowStatus.findFirst({
      where: { id, workspaceId: actor.workspaceId, archivedAt: null },
    });
    if (!status) throw new NotFoundException('Workflow status not found.');
    return { affected: await this.db.task.count({ where: { workspaceId: actor.workspaceId, statusId: id } }) };
  }

  updateStatus(actor: Actor, id: string, input: z.infer<typeof updateStatusSchema>) {
    return this.db.$transaction(async tx => {
      await lockWorkflow(tx);
      const status = await tx.workflowStatus.findFirst({
        where: { id, workspaceId: actor.workspaceId, archivedAt: null },
      });
      if (!status) throw new NotFoundException('Workflow status not found.');
      const replacement = input.replacementId
        ? await tx.workflowStatus.findFirst({
            where: {
              id: input.replacementId,
              workspaceId: actor.workspaceId,
              workflowId: status.workflowId,
              archivedAt: null,
            },
          })
        : null;
      if (input.replacementId && !replacement) {
        throw new BadRequestException('Replacement status must belong to the same workflow.');
      }
      if (replacement?.id === id) throw new BadRequestException('Choose a different status.');

      const nextIsComplete =
        input.category !== undefined
          ? input.category === 'DONE'
          : input.isComplete ?? status.isComplete;
      const nextCategory = normalizeCategory(input.category ?? status.category, nextIsComplete);

      const completionChanged = nextIsComplete !== status.isComplete;
      if (completionChanged || replacement) {
        const where = { workspaceId: actor.workspaceId, statusId: id };
        const count = await tx.task.count({ where });
        if (count && !input.confirm) throw new ConflictException(`Confirm the change to ${count} tasks.`);
        const next = replacement ?? { id: status.id, name: input.name ?? status.name, isComplete: nextIsComplete };
        await migrateStatusTasks(tx, actor, status, next);
        if (replacement) {
          if (status.workflowId) {
            await tx.workflow.updateMany({
              where: { id: status.workflowId, defaultStatusId: id },
              data: { defaultStatusId: replacement.id },
            });
          }
          await tx.workspace.updateMany({
            where: { id: actor.workspaceId, defaultStatusId: id },
            data: { defaultStatusId: replacement.id },
          });
        }
      }
      return tx.workflowStatus.update({
        where: { id },
        data: {
          name: input.name,
          nameKey: input.name?.toLowerCase(),
          color: input.color,
          category: nextCategory,
          isComplete: nextIsComplete,
          allowedTypes: input.allowedTypes,
          archivedAt: replacement ? new Date() : undefined,
        },
      });
    }, { timeout: 15000 });
  }

  // ── Multi-Workflow Management ──────────────────────────────────────────────
  createWorkflow(actor: Actor, input: z.infer<typeof createWorkflowSchema>) {
    return this.db.$transaction(async tx => {
      await lockWorkflow(tx);
      const wf = await tx.workflow.create({
        data: {
          workspaceId: actor.workspaceId,
          name: input.name,
          description: input.description ?? '',
          isDefault: false,
          enforceTransitions: input.enforceTransitions ?? false,
        },
      });

      const presetKey = input.preset ?? 'SOFTWARE';
      if (presetKey === 'CLONE') {
        const source = await this.resolveTargetWorkflow(tx, actor, input.sourceWorkflowId);
        const sourceStatuses = await tx.workflowStatus.findMany({
          where: { workflowId: source.id, archivedAt: null },
          orderBy: [{ position: 'asc' }, { id: 'asc' }],
        });
        const idMap = new Map<string, string>();
        for (const s of sourceStatuses) {
          const createdStatus = await tx.workflowStatus.create({
            data: {
              workspaceId: actor.workspaceId,
              workflowId: wf.id,
              name: s.name,
              nameKey: s.nameKey,
              color: s.color,
              position: s.position,
              category: s.category,
              isComplete: s.isComplete,
              allowedTypes: [...s.allowedTypes],
            },
          });
          idMap.set(s.id, createdStatus.id);
        }
        const sourceTransitions = await tx.workflowTransition.findMany({
          where: { workflowId: source.id },
          orderBy: [{ position: 'asc' }],
        });
        for (const t of sourceTransitions) {
          const fromStatusId = idMap.get(t.fromStatusId);
          const toStatusId = idMap.get(t.toStatusId);
          if (!fromStatusId || !toStatusId) continue;
          await tx.workflowTransition.create({
            data: {
              workflowId: wf.id,
              name: t.name,
              fromStatusId,
              toStatusId,
              allowedRoleKeys: [...t.allowedRoleKeys],
              requireAssignee: t.requireAssignee,
              requireDueDate: t.requireDueDate,
              requireEstimate: t.requireEstimate,
              requireOpenSubtasksDone: t.requireOpenSubtasksDone,
              requireBlockersResolved: t.requireBlockersResolved,
              requireResolution: t.requireResolution,
              promptComment: t.promptComment,
              position: t.position,
            },
          });
        }
        const mappedDefault = source.defaultStatusId ? idMap.get(source.defaultStatusId) : undefined;
        const firstStatus = [...idMap.values()][0];
        if (mappedDefault || firstStatus) {
          await tx.workflow.update({
            where: { id: wf.id },
            data: { defaultStatusId: mappedDefault ?? firstStatus },
          });
        }
      } else {
        const templateRows = workflowPresets[presetKey];
        const created = await Promise.all(
          templateRows.map((row, position) =>
            tx.workflowStatus.create({
              data: {
                workspaceId: actor.workspaceId,
                workflowId: wf.id,
                name: row.name,
                nameKey: row.name.toLowerCase(),
                color: row.color,
                position,
                category: row.category,
                isComplete: row.isComplete,
                allowedTypes: [...row.allowedTypes],
              },
            }),
          ),
        );
        if (created[0]) {
          await tx.workflow.update({
            where: { id: wf.id },
            data: { defaultStatusId: created[0].id },
          });
        }
      }

      return tx.workflow.findUniqueOrThrow({
        where: { id: wf.id },
        include: {
          statuses: { where: { archivedAt: null }, orderBy: [{ position: 'asc' }] },
          transitions: { orderBy: [{ position: 'asc' }] },
        },
      });
    });
  }

  async updateWorkflow(actor: Actor, id: string, input: z.infer<typeof updateWorkflowSchema>) {
    const wf = await this.db.workflow.findFirst({ where: { id, workspaceId: actor.workspaceId } });
    if (!wf) throw new NotFoundException('Workflow not found.');
    if (input.defaultStatusId) {
      const status = await this.db.workflowStatus.findFirst({
        where: { id: input.defaultStatusId, workflowId: id, archivedAt: null },
      });
      if (!status) throw new BadRequestException('Choose an active status from this workflow.');
    }
    return this.db.workflow.update({
      where: { id },
      data: input,
      include: {
        statuses: { where: { archivedAt: null }, orderBy: [{ position: 'asc' }] },
        transitions: { orderBy: [{ position: 'asc' }] },
      },
    });
  }

  async deleteWorkflow(actor: Actor, id: string) {
    return this.db.$transaction(async tx => {
      const wf = await tx.workflow.findFirst({ where: { id, workspaceId: actor.workspaceId } });
      if (!wf) throw new NotFoundException('Workflow not found.');
      if (wf.isDefault) throw new BadRequestException('Cannot delete the default workspace workflow.');
      const defaultWf = await tx.workflow.findFirst({
        where: { workspaceId: actor.workspaceId, isDefault: true },
        include: { statuses: { where: { archivedAt: null }, orderBy: [{ position: 'asc' }] } },
      });
      if (!defaultWf || !defaultWf.statuses.length) {
        throw new BadRequestException('Workspace default workflow has no active statuses.');
      }
      const fallbackStatus =
        defaultWf.statuses.find(s => s.id === defaultWf.defaultStatusId) ?? defaultWf.statuses[0]!;
      const wfStatuses = await tx.workflowStatus.findMany({
        where: { workflowId: id },
        select: { id: true, isComplete: true },
      });
      const completeTarget = defaultWf.statuses.find(s => s.isComplete) ?? fallbackStatus;
      for (const s of wfStatuses) {
        const target = s.isComplete ? completeTarget : fallbackStatus;
        await tx.task.updateMany({
          where: { statusId: s.id },
          data: { statusId: target.id },
        });
      }
      await tx.project.updateMany({ where: { workflowId: id }, data: { workflowId: null } });
      await tx.workflow.delete({ where: { id } });
      return { deleted: true };
    });
  }

  // ── Directed Transitions ───────────────────────────────────────────────────
  async createTransition(
    actor: Actor,
    workflowId: string,
    input: z.infer<typeof transitionInputSchema>,
  ) {
    const wf = await this.db.workflow.findFirst({ where: { id: workflowId, workspaceId: actor.workspaceId } });
    if (!wf) throw new NotFoundException('Workflow not found.');
    if (input.fromStatusId === input.toStatusId) {
      throw new BadRequestException('Choose two different statuses for a transition.');
    }
    const [from, to] = await Promise.all([
      this.db.workflowStatus.findFirst({ where: { id: input.fromStatusId, workflowId, archivedAt: null } }),
      this.db.workflowStatus.findFirst({ where: { id: input.toStatusId, workflowId, archivedAt: null } }),
    ]);
    if (!from || !to) throw new BadRequestException('Both statuses must be active in this workflow.');
    const count = await this.db.workflowTransition.count({ where: { workflowId } });
    try {
      return await this.db.workflowTransition.create({
        data: {
          workflowId,
          name: input.name,
          fromStatusId: input.fromStatusId,
          toStatusId: input.toStatusId,
          allowedRoleKeys: input.allowedRoleKeys ?? [],
          requireAssignee: input.requireAssignee ?? false,
          requireDueDate: input.requireDueDate ?? false,
          requireEstimate: input.requireEstimate ?? false,
          requireOpenSubtasksDone: input.requireOpenSubtasksDone ?? false,
          requireBlockersResolved: input.requireBlockersResolved ?? false,
          requireResolution: input.requireResolution ?? false,
          promptComment: input.promptComment ?? false,
          position: count,
        },
      });
    } catch (err: unknown) {
      if ((err as { code?: string })?.code === 'P2002') {
        throw new ConflictException(`A transition from “${from.name}” to “${to.name}” already exists.`);
      }
      throw err;
    }
  }

  async updateTransition(
    actor: Actor,
    id: string,
    input: z.infer<typeof updateTransitionSchema>,
  ) {
    const existing = await this.db.workflowTransition.findFirst({
      where: { id, workflow: { workspaceId: actor.workspaceId } },
    });
    if (!existing) throw new NotFoundException('Transition not found.');
    if (input.fromStatusId && input.toStatusId && input.fromStatusId === input.toStatusId) {
      throw new BadRequestException('Choose two different statuses for a transition.');
    }
    return this.db.workflowTransition.update({
      where: { id },
      data: input,
    });
  }

  async deleteTransition(actor: Actor, id: string) {
    const existing = await this.db.workflowTransition.findFirst({
      where: { id, workflow: { workspaceId: actor.workspaceId } },
    });
    if (!existing) throw new NotFoundException('Transition not found.');
    await this.db.workflowTransition.delete({ where: { id } });
    return { deleted: true };
  }
}
