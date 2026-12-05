import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { IssueType, Priority } from '@prisma/client';
import { z } from 'zod';
import { Database, type Transaction } from '../db/database';
import type { Actor } from '../models/actor';
import { requireProject, resolveProjectWorkflow } from '../repositories/access.repository';
import { activity } from '../repositories/activity.repository';
import type { createAutomationSchema, updateAutomationSchema } from '../validators/automation.input';

type TaskTriggerContext = {
  id: string;
  issueKey: string;
  title: string;
  projectId: string;
  teamId: string | null;
  parentId: string | null;
  priority: Priority;
  tags: string[];
  statusId: string;
  assigneeId: string | null;
  status: { id: string; name: string; isComplete: boolean };
};

@Injectable()
export class AutomationService {
  constructor(@Inject(Database) private readonly db: Database) {}

  list(actor: Actor) {
    return this.db.automationRule.findMany({
      where: { workspaceId: actor.workspaceId },
      orderBy: [{ createdAt: 'desc' }],
    });
  }

  async create(actor: Actor, input: z.infer<typeof createAutomationSchema>) {
    if (input.projectId) {
      await requireProject(this.db, actor, input.projectId, 'MANAGE_PROJECT');
    }
    if (input.triggerStatusId) {
      const status = await this.db.workflowStatus.findFirst({
        where: { id: input.triggerStatusId, workspaceId: actor.workspaceId, archivedAt: null },
      });
      if (!status) throw new BadRequestException('Choose an active workflow status for the trigger.');
    }
    if (input.actionType === 'WEBHOOK' && !input.actionConfig.webhookUrl) {
      throw new BadRequestException('Provide a webhook URL.');
    }
    return this.db.automationRule.create({
      data: {
        workspaceId: actor.workspaceId,
        projectId: input.projectId ?? null,
        name: input.name,
        enabled: input.enabled,
        triggerType: input.triggerType,
        triggerStatusId: input.triggerStatusId ?? null,
        actionType: input.actionType,
        actionConfig: input.actionConfig,
      },
    });
  }

  async update(actor: Actor, id: string, input: z.infer<typeof updateAutomationSchema>) {
    const existing = await this.db.automationRule.findFirst({
      where: { id, workspaceId: actor.workspaceId },
    });
    if (!existing) throw new NotFoundException('Automation rule not found.');
    if (input.projectId) {
      await requireProject(this.db, actor, input.projectId, 'MANAGE_PROJECT');
    }
    return this.db.automationRule.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.projectId !== undefined ? { projectId: input.projectId } : {}),
        ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
        ...(input.triggerType !== undefined ? { triggerType: input.triggerType } : {}),
        ...(input.triggerStatusId !== undefined ? { triggerStatusId: input.triggerStatusId } : {}),
        ...(input.actionType !== undefined ? { actionType: input.actionType } : {}),
        ...(input.actionConfig !== undefined ? { actionConfig: input.actionConfig } : {}),
      },
    });
  }

  async remove(actor: Actor, id: string) {
    const deleted = await this.db.automationRule.deleteMany({
      where: { id, workspaceId: actor.workspaceId },
    });
    if (!deleted.count) throw new NotFoundException('Automation rule not found.');
    return { deleted: true };
  }

  async runTriggers(
    db: Transaction,
    actor: Actor,
    task: TaskTriggerContext,
    triggerType: 'TASK_CREATED' | 'STATUS_CHANGED',
    _previousStatusId: string | null,
  ) {
    const rules = await db.automationRule.findMany({
      where: {
        workspaceId: actor.workspaceId,
        enabled: true,
        triggerType,
        OR: [{ projectId: null }, { projectId: task.projectId }],
      },
      orderBy: { createdAt: 'asc' },
    });

    for (const rule of rules) {
      if (rule.triggerStatusId && rule.triggerStatusId !== task.statusId) continue;
      const config = (rule.actionConfig ?? {}) as {
        priority?: Priority;
        tag?: string;
        webhookUrl?: string;
      };

      if (rule.actionType === 'ASSIGN_TEAM_LEAD' && task.teamId) {
        const team = await db.team.findUnique({
          where: { id: task.teamId },
          select: { leadId: true },
        });
        if (team?.leadId && team.leadId !== task.assigneeId) {
          await db.task.update({
            where: { id: task.id },
            data: { assigneeId: team.leadId, version: { increment: 1 } },
          });
          await activity(db, task.id, actor.id, 'automation.executed', {
            ruleName: rule.name,
            actionType: rule.actionType,
          });
        }
      } else if (rule.actionType === 'SET_PRIORITY' && config.priority && config.priority !== task.priority) {
        await db.task.update({
          where: { id: task.id },
          data: { priority: config.priority, version: { increment: 1 } },
        });
        await activity(db, task.id, actor.id, 'automation.executed', {
          ruleName: rule.name,
          actionType: rule.actionType,
          priority: config.priority,
        });
      } else if (rule.actionType === 'ADD_TAG' && config.tag && !task.tags.includes(config.tag)) {
        await db.task.update({
          where: { id: task.id },
          data: { tags: [...task.tags, config.tag], version: { increment: 1 } },
        });
        await activity(db, task.id, actor.id, 'automation.executed', {
          ruleName: rule.name,
          actionType: rule.actionType,
          tag: config.tag,
        });
      } else if (rule.actionType === 'AUTO_CLOSE_PARENT' && task.parentId && task.status.isComplete) {
        const openSiblings = await db.task.count({
          where: { parentId: task.parentId, archivedAt: null, status: { isComplete: false } },
        });
        if (openSiblings === 0) {
          const parent = await db.task.findUnique({
            where: { id: task.parentId },
            select: { id: true, projectId: true, issueType: true, status: { select: { isComplete: true } } },
          });
          if (parent && !parent.status.isComplete) {
            const wf = await resolveProjectWorkflow(db, actor, parent.projectId);
            const doneStatus = await db.workflowStatus.findFirst({
              where: {
                workspaceId: actor.workspaceId,
                archivedAt: null,
                isComplete: true,
                ...(wf ? { workflowId: wf.id } : {}),
                allowedTypes: { has: parent.issueType as IssueType },
              },
              orderBy: [{ position: 'asc' }],
            });
            if (doneStatus) {
              await db.task.update({
                where: { id: parent.id },
                data: {
                  statusId: doneStatus.id,
                  completedAt: new Date(),
                  inProgressAt: new Date(),
                  version: { increment: 1 },
                },
              });
              await activity(db, parent.id, actor.id, 'automation.executed', {
                ruleName: rule.name,
                actionType: rule.actionType,
                status: doneStatus.name,
              });
            }
          }
        }
      } else if (rule.actionType === 'WEBHOOK' && config.webhookUrl) {
        const payload = {
          event: triggerType,
          ruleName: rule.name,
          workspaceId: actor.workspaceId,
          projectId: task.projectId,
          task: {
            id: task.id,
            issueKey: task.issueKey,
            title: task.title,
            status: task.status.name,
            priority: task.priority,
          },
        };
        void fetch(config.webhookUrl, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(3000),
        }).catch(() => {});
        await activity(db, task.id, actor.id, 'automation.executed', {
          ruleName: rule.name,
          actionType: rule.actionType,
        });
      }
    }
  }
}
