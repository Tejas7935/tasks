import { randomBytes } from 'node:crypto';
import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { IssueType, Prisma } from '@prisma/client';
import type { z } from 'zod';
import { Database, type Transaction } from '../db/database';
import type { Actor } from '../models/actor';
import {
  activeStatus,
  actorProjectRoleKeys,
  defaultProject,
  requireProject,
  requireTask,
  requireWorkspaceMember,
  resolveProjectWorkflow,
  taskScope,
} from '../repositories/access.repository';
import { activity } from '../repositories/activity.repository';
import { allocateIssueKey, lockProjectOrder, nextTaskPosition } from '../repositories/lists.repository';
import { lockDependencies, TasksRepository } from '../repositories/tasks.repository';
import { lockWorkflow } from '../repositories/workflow.repository';
import type { BulkTask, CreateTask, MyTasksFilter, TaskFilter, UpdateTask } from '../validators/task.input';
import type { createBugFromAlertSchema, syncSentrySchema } from '../validators/monitoring.input';
import { AutomationService } from './automation.service';
import { MonitoringService, type ParsedAlert } from './monitoring.service';
import { notifyTaskRecipients } from './notifications.service';

@Injectable()
export class TasksService {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(TasksRepository) private readonly repository: TasksRepository,
    @Inject(AutomationService) private readonly automations: AutomationService,
    @Inject(MonitoringService) private readonly monitoring: MonitoringService,
  ) {}

  query(actor: Actor, input: TaskFilter) {
    return this.repository.query(actor, input);
  }

  myTasks(actor: Actor, input: MyTasksFilter) {
    return this.repository.myTasks(actor, input);
  }

  myStats(actor: Actor) {
    return this.repository.myStats(actor);
  }

  tags(actor: Actor) {
    return this.repository.distinctTags(actor);
  }

  detail(actor: Actor, id: string) {
    return this.repository.detail(actor, id);
  }

  createTask(actor: Actor, input: CreateTask) {
    return this.db.$transaction(tx => this.create(tx, actor, input));
  }

  updateTask(actor: Actor, id: string, input: UpdateTask) {
    return this.db.$transaction(tx => this.update(tx, actor, id, input));
  }

  async archiveTask(actor: Actor, id: string, archived: boolean) {
    await this.db.$transaction(tx => this.archive(tx, actor, id, archived));
    return { archived };
  }

  async deleteDraft(actor: Actor, id: string) {
    await this.db.$transaction(async tx => {
      const task = await requireTask(tx, actor, id, true);
      if (!task.draft) throw new BadRequestException('Only draft issues can be permanently discarded. Archive active issues instead.');
      await this.repository.deleteDraft(tx, id);
    });
    return { deleted: true };
  }

  async bulk(actor: Actor, input: BulkTask) {
    await this.db.$transaction(async tx => {
      for (const id of [...new Set(input.ids)].sort()) {
        if (input.archived !== undefined) await this.archive(tx, actor, id, input.archived);
        else {
          const task = await requireTask(tx, actor, id, true);
          await this.update(tx, actor, id, {
            version: task.version,
            statusId: input.statusId,
            priority: input.priority,
            sprintId: input.sprintId,
            releaseId: input.releaseId,
          });
        }
      }
    }, { timeout: 15000 });
    return { saved: true };
  }

  private async resolveLinkedProjectIds(
    db: Transaction,
    actor: Actor,
    primaryProjectId: string,
    candidateIds: string[],
  ) {
    const filtered = [...new Set(candidateIds)].filter(pid => pid && pid !== primaryProjectId);
    for (const pid of filtered) {
      const target = await requireProject(db, actor, pid, false);
      if (target.archivedAt) throw new BadRequestException('Cannot link to an archived project.');
    }
    return filtered;
  }

  async create(db: Transaction, actor: Actor, input: CreateTask, source = 'task.created') {
    const { projectId: requestedProjectId, linkedProjectIds = [], watcherIds, parentId, epicId, issueType: requestedType, ...fields } = input;
    await lockWorkflow(db, true);

    let parent: Awaited<ReturnType<typeof requireTask>> | null = null;
    if (parentId) {
      parent = await requireTask(db, actor, parentId, 'CREATE_ISSUES');
      if (parent.archivedAt) throw new BadRequestException('Restore the parent issue before adding a subtask.');
      if (parent.issueType === 'EPIC') throw new BadRequestException('Link Stories, Tasks, or Bugs to an Epic instead of creating subtasks directly under an Epic.');
      if (parent.issueType === 'SUBTASK') throw new BadRequestException('Subtasks cannot have nested subtasks.');
      if (requestedType && requestedType !== 'SUBTASK' && requestedType !== 'TASK') {
        throw new BadRequestException('Child subtasks must use the Subtask issue type.');
      }
    }

    const issueType: IssueType = parentId ? 'SUBTASK' : (requestedType ?? 'TASK');
    if (issueType === 'SUBTASK' && !parentId) {
      throw new BadRequestException('Choose a parent issue for this subtask.');
    }

    let epic: Awaited<ReturnType<typeof requireTask>> | null = null;
    if (epicId) {
      if (issueType === 'EPIC' || issueType === 'SUBTASK') {
        throw new BadRequestException('Only Stories, Tasks, and Bugs can link directly to an Epic.');
      }
      epic = await requireTask(db, actor, epicId, 'BROWSE_PROJECT');
      if (epic.archivedAt) throw new BadRequestException('Restore the Epic before linking issues to it.');
      if (epic.issueType !== 'EPIC') throw new BadRequestException('The linked Epic must have the Epic issue type.');
    }

    const resolvedProjectId = parent?.projectId ?? requestedProjectId ?? epic?.projectId ?? (await defaultProject(db, actor, 'CREATE_ISSUES')).id;
    const project = await requireProject(db, actor, resolvedProjectId, 'CREATE_ISSUES');
    if (project.archivedAt) throw new BadRequestException('Restore the project before adding issues.');

    if (fields.teamId) {
      const team = await db.team.findFirst({
        where: { id: fields.teamId, workspaceId: actor.workspaceId, archivedAt: null },
        select: { id: true },
      });
      if (!team) throw new BadRequestException('Choose an active team.');
    }

    if (fields.sprintId) {
      const sprint = await db.sprint.findFirst({ where: { id: fields.sprintId, projectId: project.id, state: { not: 'COMPLETED' } } });
      if (!sprint) throw new BadRequestException('Choose an active or planned sprint from this project.');
    }
    if (fields.releaseId) {
      const release = await db.release.findFirst({ where: { id: fields.releaseId, projectId: project.id, status: { not: 'ARCHIVED' } } });
      if (!release) throw new BadRequestException('Choose an active release from this project.');
    }

    const status = await activeStatus(db, actor, fields.statusId, issueType, project.id);
    if (fields.startDate && fields.dueDate && fields.startDate > fields.dueDate) {
      throw new BadRequestException('Due date must be on or after the start date.');
    }
    if (fields.assigneeId) await requireWorkspaceMember(db, actor, fields.assigneeId);
    const uniqueWatchers = [...new Set(watcherIds)];
    for (const watcherId of uniqueWatchers) await requireWorkspaceMember(db, actor, watcherId);
    const validLinkedProjectIds = await this.resolveLinkedProjectIds(db, actor, project.id, linkedProjectIds);

    await lockProjectOrder(db, project.id);
    const [{ issueNumber, issueKey }, position] = await Promise.all([
      allocateIssueKey(db, project.id),
      nextTaskPosition(db, project.id),
    ]);

    const task = await this.repository.create(db, actor, {
      ...fields,
      workspaceId: actor.workspaceId,
      creatorId: actor.id,
      projectId: project.id,
      issueNumber,
      issueKey,
      issueType,
      statusId: status.id,
      parentId,
      epicId: issueType === 'EPIC' || issueType === 'SUBTASK' ? null : epicId,
      position,
      inProgressAt: status.category !== 'TODO' || status.isComplete ? new Date() : null,
      completedAt: status.isComplete ? new Date() : null,
      watchers: uniqueWatchers.length ? { createMany: { data: uniqueWatchers.map(userId => ({ userId })) } } : undefined,
      linkedProjects: validLinkedProjectIds.length
        ? { createMany: { data: validLinkedProjectIds.map(pid => ({ projectId: pid })) } }
        : undefined,
    });

    await activity(db, task.id, actor.id, source, { title: task.title, issueKey: task.issueKey, issueType: task.issueType });
    if (status.isComplete) await activity(db, task.id, actor.id, 'task.completed');
    if (parentId) await activity(db, parentId, actor.id, 'subtask.added', { title: task.title, issueKey: task.issueKey });
    if (epicId) await activity(db, epicId, actor.id, 'epic.linked', { title: task.title, issueKey: task.issueKey });
    if (task.assigneeId && task.assigneeId !== actor.id) {
      await notifyTaskRecipients(db, task.id, [task.assigneeId], 'assigned', `Assigned to ${task.issueKey} “${task.title}”`);
    }
    await this.automations.runTriggers(db, actor, task, 'TASK_CREATED', null);
    return this.repository.byId(db, actor, task.id);
  }

  async update(db: Transaction, actor: Actor, id: string, input: UpdateTask) {
    await lockWorkflow(db, true);
    const { version, linkedProjectIds, transitionComment, ...patch } = input;
    const transitionOnly =
      patch.statusId !== undefined &&
      patch.title === undefined &&
      patch.description === undefined &&
      patch.priority === undefined &&
      patch.issueType === undefined &&
      patch.epicId === undefined &&
      patch.parentId === undefined &&
      patch.projectId === undefined &&
      linkedProjectIds === undefined &&
      patch.sprintId === undefined &&
      patch.releaseId === undefined &&
      patch.startDate === undefined &&
      patch.dueDate === undefined &&
      patch.tags === undefined &&
      patch.estimatedMinutes === undefined &&
      patch.actualMinutes === undefined &&
      patch.creatorId === undefined &&
      patch.assigneeId === undefined &&
      patch.teamId === undefined &&
      patch.draft === undefined;
    const task = await requireTask(db, actor, id, transitionOnly ? 'TRANSITION_ISSUES' : 'EDIT_ISSUES');
    if (task.archivedAt) throw new BadRequestException('Restore the issue before editing.');
    if (version !== task.version) throw new ConflictException('The issue changed. Refresh before saving.');

    const nextIssueType: IssueType = patch.issueType ?? task.issueType;
    let nextParentId = patch.parentId === undefined ? task.parentId : patch.parentId;
    let nextEpicId = patch.epicId === undefined ? task.epicId : patch.epicId;
    let nextProjectId = patch.projectId ?? task.projectId;

    if (patch.issueType && patch.issueType !== task.issueType) {
      if (task.issueType === 'EPIC') {
        const linked = await db.task.count({ where: { epicId: id, archivedAt: null } });
        if (linked > 0) throw new BadRequestException('Unlink child issues from this Epic before changing its issue type.');
      }
      if (patch.issueType === 'EPIC') {
        const subCount = await db.task.count({ where: { parentId: id, archivedAt: null } });
        if (subCount > 0) throw new BadRequestException('Remove subtasks before converting this issue to an Epic.');
        if (nextParentId) throw new BadRequestException('An Epic cannot be a subtask.');
        if (nextEpicId) {
          patch.epicId = null;
          nextEpicId = null;
        }
      }
      if (patch.issueType === 'SUBTASK') {
        if (!nextParentId) throw new BadRequestException('Choose a parent issue before converting to a Subtask.');
        if (nextEpicId) {
          patch.epicId = null;
          nextEpicId = null;
        }
      } else if (task.issueType === 'SUBTASK' && patch.parentId === undefined) {
        patch.parentId = null;
        nextParentId = null;
      }
    }

    if (nextIssueType === 'SUBTASK' && !nextParentId) {
      throw new BadRequestException('Subtasks require a parent Story, Task, or Bug.');
    }

    if (patch.parentId !== undefined && patch.parentId !== null) {
      if (patch.parentId === id) throw new BadRequestException('An issue cannot be its own parent.');
      if (nextIssueType === 'EPIC') throw new BadRequestException('An Epic cannot have a parent issue.');
      const subCount = await db.task.count({ where: { parentId: id, archivedAt: null } });
      if (subCount > 0) throw new BadRequestException('An issue with subtasks cannot become a subtask.');
      const parent = await requireTask(db, actor, patch.parentId, true);
      if (parent.archivedAt) throw new BadRequestException('Restore the parent issue first.');
      if (parent.issueType === 'EPIC' || parent.issueType === 'SUBTASK') {
        throw new BadRequestException('Parent must be a Story, Task, or Bug.');
      }
      if (patch.issueType === undefined) patch.issueType = 'SUBTASK';
      nextProjectId = parent.projectId;
      patch.epicId = null;
      nextEpicId = null;
    }

    if (patch.epicId !== undefined && patch.epicId !== null) {
      if (patch.epicId === id) throw new BadRequestException('An Epic cannot link to itself.');
      if (nextIssueType === 'EPIC' || nextIssueType === 'SUBTASK') {
        throw new BadRequestException('Only Stories, Tasks, and Bugs can link to an Epic.');
      }
      const epic = await requireTask(db, actor, patch.epicId, true);
      if (epic.archivedAt) throw new BadRequestException('Restore the Epic before linking to it.');
      if (epic.issueType !== 'EPIC') throw new BadRequestException('Parent Epic must have the Epic issue type.');
    }

    const effectiveType = patch.issueType ?? nextIssueType;
    const destinationWorkflow =
      nextProjectId !== task.projectId ? await resolveProjectWorkflow(db, actor, nextProjectId) : null;
    let resolvedStatusId = patch.statusId ?? task.statusId;
    if (
      nextProjectId !== task.projectId &&
      patch.statusId === undefined &&
      destinationWorkflow &&
      task.status.workflowId !== destinationWorkflow.id
    ) {
      const destStatuses = await db.workflowStatus.findMany({
        where: { workflowId: destinationWorkflow.id, archivedAt: null },
        orderBy: [{ position: 'asc' }],
      });
      const fallback =
        destStatuses.find(s => s.nameKey === task.status.nameKey && s.allowedTypes.includes(effectiveType)) ??
        destStatuses.find(s => s.category === task.status.category && s.allowedTypes.includes(effectiveType)) ??
        destStatuses.find(s => s.id === destinationWorkflow.defaultStatusId && s.allowedTypes.includes(effectiveType)) ??
        destStatuses.find(s => s.allowedTypes.includes(effectiveType));
      if (fallback) {
        resolvedStatusId = fallback.id;
        patch.statusId = fallback.id;
      }
    }
    const status = await activeStatus(db, actor, resolvedStatusId, effectiveType, nextProjectId);
    const start = patch.startDate === undefined ? task.startDate : patch.startDate;
    const due = patch.dueDate === undefined ? task.dueDate : patch.dueDate;
    if (start && due && start > due) throw new BadRequestException('Due date must be on or after the start date.');
    if (patch.creatorId) await requireWorkspaceMember(db, actor, patch.creatorId);
    if (patch.assigneeId) await requireWorkspaceMember(db, actor, patch.assigneeId);
    if (patch.teamId) {
      const team = await db.team.findFirst({
        where: { id: patch.teamId, workspaceId: actor.workspaceId, archivedAt: null },
        select: { id: true },
      });
      if (!team) throw new BadRequestException('Choose an active team.');
    }

    if (patch.statusId && status.id !== task.statusId && nextProjectId === task.projectId) {
      const workflow = await resolveProjectWorkflow(db, actor, nextProjectId);
      const transition = workflow
        ? await db.workflowTransition.findUnique({
            where: {
              workflowId_fromStatusId_toStatusId: {
                workflowId: workflow.id,
                fromStatusId: task.statusId,
                toStatusId: status.id,
              },
            },
          })
        : null;
      if (workflow?.enforceTransitions && !transition) {
        throw new BadRequestException(`Transition from “${task.status.name}” to “${status.name}” is not allowed by this workflow.`);
      }
      if (transition) {
        if (transition.allowedRoleKeys.length > 0 && actor.role !== 'OWNER') {
          const roleKeys = await actorProjectRoleKeys(db, actor, nextProjectId);
          if (!transition.allowedRoleKeys.some(key => roleKeys.includes(key))) {
            throw new BadRequestException(`Your project role cannot move issues from “${task.status.name}” to “${status.name}”.`);
          }
        }
        const nextAssigneeId = patch.assigneeId === undefined ? task.assigneeId : patch.assigneeId;
        if (transition.requireAssignee && !nextAssigneeId) {
          throw new BadRequestException('An assignee is required for this workflow transition.');
        }
        if (transition.requireDueDate && !due) {
          throw new BadRequestException('A due date is required for this workflow transition.');
        }
        const nextEstimate = patch.estimatedMinutes === undefined ? task.estimatedMinutes : patch.estimatedMinutes;
        if (transition.requireEstimate && (nextEstimate === null || nextEstimate === undefined || nextEstimate <= 0)) {
          throw new BadRequestException('An estimate is required for this workflow transition.');
        }
        if (transition.requireOpenSubtasksDone) {
          const openSubtasks = await db.task.count({
            where: { parentId: task.id, archivedAt: null, status: { isComplete: false } },
          });
          if (openSubtasks > 0) {
            throw new BadRequestException('Complete all open subtasks before making this transition.');
          }
        }
        if (transition.requireBlockersResolved) {
          const openBlockers = await db.dependency.count({
            where: { blockedId: task.id, blocker: { archivedAt: null, status: { isComplete: false } } },
          });
          if (openBlockers > 0) {
            throw new BadRequestException('Resolve all blocking issues before making this transition.');
          }
        }
        const nextResolution = patch.resolution === undefined ? task.resolution : patch.resolution;
        if (transition.requireResolution && status.isComplete && !nextResolution?.trim()) {
          throw new BadRequestException('Select a resolution before completing this issue.');
        }
      }
    }

    const extraData: Prisma.TaskUncheckedUpdateManyInput = {};
    if (nextProjectId !== task.projectId) {
      if (effectiveType === 'SUBTASK' && patch.projectId && patch.parentId === undefined) {
        throw new BadRequestException('Move the parent issue instead of moving a subtask to another project.');
      }
      const destination = await requireProject(db, actor, nextProjectId, true);
      if (destination.archivedAt) throw new BadRequestException('Restore the destination project first.');
      await lockProjectOrder(db, destination.id);
      const [{ issueNumber, issueKey }, position] = await Promise.all([
        allocateIssueKey(db, destination.id),
        nextTaskPosition(db, destination.id),
      ]);
      extraData.projectId = destination.id;
      extraData.issueNumber = issueNumber;
      extraData.issueKey = issueKey;
      extraData.position = position;
      if (patch.sprintId === undefined) extraData.sprintId = null;
      if (patch.releaseId === undefined) extraData.releaseId = null;
    }

    if (patch.sprintId) {
      const sprint = await db.sprint.findFirst({ where: { id: patch.sprintId, projectId: nextProjectId, state: { not: 'COMPLETED' } } });
      if (!sprint) throw new BadRequestException('Choose an active or planned sprint from this project.');
    }
    if (patch.releaseId) {
      const release = await db.release.findFirst({ where: { id: patch.releaseId, projectId: nextProjectId, status: { not: 'ARCHIVED' } } });
      if (!release) throw new BadRequestException('Choose an active release from this project.');
    }

    const changes: Prisma.InputJsonObject[] = [];
    for (const [field, value] of Object.entries(patch) as [keyof typeof patch, Prisma.InputJsonValue | null][]) {
      if (value === undefined || JSON.stringify(task[field as keyof typeof task]) === JSON.stringify(value)) continue;
      changes.push({
        field,
        from: field === 'statusId' ? task.status.name : task[field as keyof typeof task] as Prisma.InputJsonValue,
        to: field === 'statusId' ? status.name : value,
      });
    }

    let nextLinkedIds: string[] | null = null;
    if (linkedProjectIds !== undefined) {
      nextLinkedIds = await this.resolveLinkedProjectIds(db, actor, nextProjectId, linkedProjectIds);
      const currentLinks = await db.taskProjectLink.findMany({
        where: { taskId: task.id },
        select: { projectId: true },
        orderBy: { createdAt: 'asc' },
      });
      const currentIds = currentLinks.map(l => l.projectId);
      const sameSet =
        currentIds.length === nextLinkedIds.length &&
        nextLinkedIds.every(pid => currentIds.includes(pid));
      if (sameSet) nextLinkedIds = null;
      else {
        changes.push({
          field: 'linkedProjects',
          from: currentIds,
          to: nextLinkedIds,
        });
      }
    } else if (extraData.projectId) {
      await db.taskProjectLink.deleteMany({ where: { taskId: task.id, projectId: nextProjectId } });
    }

    if (!changes.length && !Object.keys(extraData).length && nextLinkedIds === null) {
      return this.repository.byId(db, actor, task.id);
    }

    const updated = await this.repository.updateVersion(db, task.id, version, {
      ...patch,
      ...extraData,
      inProgressAt: status.category !== 'TODO' || status.isComplete ? task.inProgressAt ?? new Date() : task.inProgressAt,
      completedAt: status.isComplete ? task.completedAt ?? new Date() : null,
      ...(!status.isComplete && task.status.isComplete && patch.resolution === undefined ? { resolution: null } : {}),
    });
    if (!updated.count) throw new ConflictException('The issue changed. Refresh before saving.');

    if (nextLinkedIds !== null) {
      await db.taskProjectLink.deleteMany({
        where: {
          taskId: task.id,
          ...(nextLinkedIds.length ? { projectId: { notIn: nextLinkedIds } } : {}),
        },
      });
      if (nextLinkedIds.length) {
        await db.taskProjectLink.createMany({
          data: nextLinkedIds.map(pid => ({ taskId: task.id, projectId: pid })),
          skipDuplicates: true,
        });
      }
    }

    // Move child subtasks along when parent moves projects
    if (extraData.projectId) {
      const childSubtasks = await db.task.findMany({ where: { parentId: task.id }, select: { id: true } });
      for (const sub of childSubtasks) {
        const subKey = await allocateIssueKey(db, extraData.projectId as string);
        await db.task.update({
          where: { id: sub.id },
          data: { projectId: extraData.projectId as string, issueNumber: subKey.issueNumber, issueKey: subKey.issueKey },
        });
      }
    }

    await activity(db, task.id, actor.id, 'task.updated', { changes });
    if (patch.assigneeId && patch.assigneeId !== task.assigneeId && patch.assigneeId !== actor.id) {
      await notifyTaskRecipients(db, task.id, [patch.assigneeId], 'assigned', `Assigned to ${extraData.issueKey ?? task.issueKey} “${task.title}”`);
    }
    if (patch.statusId && patch.statusId !== task.statusId) {
      const watchers = await db.taskWatcher.findMany({ where: { taskId: task.id, userId: { not: actor.id } } });
      await notifyTaskRecipients(db, task.id, watchers.map(watcher => watcher.userId), 'status', `“${task.title}” moved to ${status.name}`);
      if (status.isComplete && !task.status.isComplete) {
        await activity(db, task.id, actor.id, 'task.completed');
        const dependants = await db.dependency.findMany({
          where: { blockerId: task.id, blocked: { archivedAt: null, draft: false } },
          include: { blocked: { select: { title: true, creatorId: true, assigneeId: true } } },
        });
        for (const dependency of dependants) {
          const remaining = await db.dependency.count({
            where: { blockedId: dependency.blockedId, blocker: { archivedAt: null, status: { isComplete: false } } },
          });
          if (!remaining) {
            await notifyTaskRecipients(
              db,
              dependency.blockedId,
              [dependency.blocked.assigneeId ?? dependency.blocked.creatorId],
              'dependency',
              `“${dependency.blocked.title}” is unblocked`,
            );
          }
        }
      }
    }
    if (transitionComment?.trim()) {
      await db.comment.create({
        data: { taskId: task.id, authorId: actor.id, body: transitionComment.trim() },
      });
      await activity(db, task.id, actor.id, 'comment.added');
    }
    if (patch.statusId && patch.statusId !== task.statusId) {
      const refreshed = await this.repository.byId(db, actor, task.id);
      await this.automations.runTriggers(db, actor, refreshed, 'STATUS_CHANGED', task.statusId);
      if (status.isComplete !== task.status.isComplete) {
        await this.monitoring.onTaskStatusChanged(db, actor, task.id, status.isComplete);
      }
    }
    if (task.parentId) await activity(db, task.parentId, actor.id, 'subtask.updated');
    return this.repository.byId(db, actor, task.id);
  }

  async archive(db: Transaction, actor: Actor, id: string, archived: boolean) {
    const task = await requireTask(db, actor, id, true);
    if (Boolean(task.archivedAt) === archived) return;
    await this.repository.setArchived(db, id, archived);
    await activity(db, id, actor.id, archived ? 'task.archived' : 'task.restored');
    if (archived) {
      const openSubtasks = await db.task.findMany({
        where: { parentId: id, archivedAt: null, ...taskScope(actor, true) },
        select: { id: true },
      });
      for (const subtask of openSubtasks) {
        await this.repository.setArchived(db, subtask.id, true);
        await activity(db, subtask.id, actor.id, 'task.archived');
      }
    }
  }

  async dependency(actor: Actor, id: string, blockerId: string, add: boolean) {
    return this.db.$transaction(async tx => {
      await lockDependencies(tx);
      const task = await requireTask(tx, actor, id, true);
      const blocker = await requireTask(tx, actor, blockerId);
      const key = { blockerId, blockedId: id };
      if (add) {
        if (task.archivedAt || blocker.archivedAt) throw new BadRequestException('Restore archived issues before linking them.');
        if (await this.repository.dependencyWouldCycle(tx, id, blockerId)) throw new BadRequestException('This link would create a dependency cycle.');
        const change = await tx.dependency.createMany({ data: key, skipDuplicates: true });
        if (change.count) await activity(tx, id, actor.id, 'dependency.added');
      } else {
        const change = await tx.dependency.deleteMany({ where: key });
        if (change.count) await activity(tx, id, actor.id, 'dependency.removed');
      }
      return { saved: true };
    });
  }

  async watch(actor: Actor, id: string, watching: boolean) {
    return this.db.$transaction(async tx => {
      const task = await requireTask(tx, actor, id);
      if (task.archivedAt || task.draft) throw new BadRequestException('Publish or restore the issue before watching.');
      if (watching) {
        const created = await tx.taskWatcher.createMany({ data: { taskId: id, userId: actor.id }, skipDuplicates: true });
        if (created.count) await activity(tx, id, actor.id, 'watcher.added');
      } else {
        const removed = await tx.taskWatcher.deleteMany({ where: { taskId: id, userId: actor.id } });
        if (removed.count) await activity(tx, id, actor.id, 'watcher.removed');
      }
      return { watching };
    });
  }

  async createBugFromAlert(actor: Actor, input: z.infer<typeof createBugFromAlertSchema>) {
    return this.db.$transaction(async tx => {
      await requireProject(tx, actor, input.projectId, 'CREATE_ISSUES');
      const parsed: ParsedAlert = {
        provider: input.provider,
        externalIssueId: input.externalIssueId || `manual-${randomBytes(5).toString('hex')}`,
        externalShortId: input.externalShortId ?? null,
        title: input.title,
        level: input.level,
        environment: input.environment ?? null,
        releaseVersion: input.releaseVersion ?? null,
        culprit: input.culprit ?? null,
        stackTrace: input.stackTrace,
        occurrenceCount: input.occurrenceCount,
        affectedUsers: input.affectedUsers,
        externalUrl: input.externalUrl ?? null,
      };
      if (input.externalIssueId) {
        const existing = await this.monitoring.upsertAlertDeduplicated(tx, actor, input.integrationId ?? null, parsed);
        if (existing) {
          return { deduplicated: true, taskId: existing.task.id, issueKey: existing.task.issueKey, alert: existing.alert };
        }
      }
      const releaseId = await this.monitoring.resolveProjectReleaseId(tx, input.projectId, parsed.releaseVersion);
      const bugFields = this.monitoring.buildBugFields(parsed, input.projectId, input.assigneeId ?? null, releaseId);
      const task = await this.create(
        tx,
        actor,
        {
          ...bugFields,
          watcherIds: [],
          linkedProjectIds: [],
          draft: false,
        },
        'monitoring.created',
      );
      const alert = await this.monitoring.createAlertRecord(tx, actor.workspaceId, input.integrationId ?? null, task.id, parsed);
      return { created: true, taskId: task.id, issueKey: task.issueKey, id: task.id, alert };
    });
  }

  private async upsertOrCreateBugFromAlert(
    tx: Transaction,
    actor: Actor,
    projectId: string,
    integrationId: string | null,
    assigneeId: string | null,
    parsed: ParsedAlert,
    allowCreate = true,
  ) {
    const existing = await this.monitoring.upsertAlertDeduplicated(tx, actor, integrationId, parsed);
    if (existing) {
      return {
        status: 'deduplicated' as const,
        taskId: existing.task.id,
        issueKey: existing.task.issueKey,
        alert: existing.alert,
      };
    }
    if (!allowCreate) {
      return { status: 'ignored' as const, reason: 'autoCreateBugs is disabled on this integration.' };
    }
    const releaseId = await this.monitoring.resolveProjectReleaseId(tx, projectId, parsed.releaseVersion);
    const bugFields = this.monitoring.buildBugFields(parsed, projectId, assigneeId, releaseId);
    const task = await this.create(
      tx,
      actor,
      {
        ...bugFields,
        watcherIds: [],
        linkedProjectIds: [],
        draft: false,
      },
      'monitoring.created',
    );
    const alert = await this.monitoring.createAlertRecord(tx, actor.workspaceId, integrationId, task.id, parsed);
    return { status: 'created' as const, taskId: task.id, issueKey: task.issueKey, alert };
  }

  async ingestMonitoringWebhook(integrationId: string, secret: string, payload: Record<string, unknown>) {
    const { integration, actor } = await this.monitoring.verifyWebhook(integrationId, secret);
    const parsed = this.monitoring.parseWebhookPayload(integration.provider, payload, integration.externalBaseUrl);
    return this.db.$transaction(tx =>
      this.upsertOrCreateBugFromAlert(
        tx,
        actor,
        integration.projectId,
        integration.id,
        integration.defaultAssigneeId ?? null,
        parsed,
        integration.autoCreateBugs,
      ),
    );
  }

  async syncSentryIntegration(
    actor: Actor,
    integrationId: string,
    opts: z.infer<typeof syncSentrySchema>,
  ) {
    const { integration, parsedAlerts, scannedProjects } =
      await this.monitoring.fetchSentryIssuesForSync(actor, integrationId, opts);
    let created = 0;
    let updated = 0;
    const createdKeys: string[] = [];

    for (const parsed of parsedAlerts) {
      const outcome = await this.db.$transaction(tx =>
        this.upsertOrCreateBugFromAlert(
          tx,
          actor,
          integration.projectId,
          integration.id,
          integration.defaultAssigneeId ?? null,
          parsed,
          true,
        ),
      );
      if (outcome.status === 'created') {
        created++;
        if (createdKeys.length < 10) createdKeys.push(outcome.issueKey);
      } else if (outcome.status === 'deduplicated') {
        updated++;
      }
    }

    await this.monitoring.markIntegrationSynced(integration.id);
    return {
      synced: created + updated,
      created,
      updated,
      scannedProjects,
      createdKeys,
    };
  }

  async testMonitoringIntegration(actor: Actor, integrationId: string) {
    const integration = await this.db.monitoringIntegration.findFirst({
      where: { id: integrationId, workspaceId: actor.workspaceId },
    });
    if (!integration) throw new NotFoundException('Monitoring integration not found.');
    const sampleId = `${integration.provider.toLowerCase()}-sample-${Date.now()}`;
    const samplePayload: Record<string, unknown> =
      integration.provider === 'DATADOG'
        ? {
            id: sampleId,
            title: 'High 5xx error rate on /api/v1/checkout',
            priority: 'P1',
            tags: ['environment:production', 'release:v1.0.0'],
            body: 'Error: Upstream payment gateway timed out after 5000ms\n  at processPayment (src/services/checkout.ts:84:15)\n  at CheckoutController.submit (src/controllers/checkout.ts:42:9)',
            occurrenceCount: 28,
            affectedUsers: 11,
          }
        : integration.provider === 'LOGROCKET'
          ? {
              issueId: sampleId,
              title: 'Unhandled Promise Rejection in DashboardChart',
              level: 'error',
              environment: 'production',
              release: 'v1.0.0',
              eventCount: 19,
              userCount: 7,
              stacktrace:
                'TypeError: Cannot read properties of undefined (reading "series")\n  at renderChart (src/components/Chart.tsx:61:22)\n  at DashboardPage (src/pages/DashboardPage.tsx:112:7)',
            }
          : {
              data: {
                issue: {
                  id: sampleId,
                  shortId: 'PROD-42',
                  title: 'TypeError: Cannot read properties of undefined (reading "id")',
                  level: 'error',
                  culprit: 'POST /api/v1/orders (orders.service.ts:92)',
                  count: 42,
                  userCount: 14,
                  web_url: `${integration.externalBaseUrl || 'https://sentry.io'}/issues/${sampleId}/`,
                },
                event: {
                  environment: 'production',
                  release: 'v1.0.0',
                  exception: {
                    values: [
                      {
                        type: 'TypeError',
                        value: 'Cannot read properties of undefined (reading "id")',
                        stacktrace: {
                          frames: [
                            { function: 'Router.handle', filename: 'src/router.ts', lineno: 34 },
                            { function: 'OrdersService.createOrder', filename: 'src/orders/orders.service.ts', lineno: 92, colno: 18 },
                          ],
                        },
                      },
                    ],
                  },
                },
              },
            };
    return this.ingestMonitoringWebhook(integration.id, integration.webhookSecret, samplePayload);
  }

  async syncMonitoringAlert(actor: Actor, taskId: string, alertId: string) {
    const task = await requireTask(this.db, actor, taskId, 'TRANSITION_ISSUES');
    return this.monitoring.manualResolveSync(actor, task.id, alertId);
  }
}
