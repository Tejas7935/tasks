import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import { Database } from '../db/database';
import type { Actor } from '../models/actor';
import { legacyRoleForPermissions } from '../models/permissions';
import {
  defaultProjectRoleId,
  requireProject,
  requireTask,
  requireWorkspaceMember,
  requireWorkspacePermission,
} from '../repositories/access.repository';
import { activity } from '../repositories/activity.repository';
import { lockProjectOrder, saveTaskOrder, suggestProjectKey, taskIdsInOrder } from '../repositories/lists.repository';
import {
  completeSprintSchema,
  createListSchema,
  createReleaseSchema,
  createSprintSchema,
  reorderTasksSchema,
  setBoardColumnsSchema,
  setProjectWorkflowSchema,
  shareSchema,
  shareTeamSchema,
  updateListSchema,
  updateReleaseSchema,
  updateSprintSchema,
} from '../validators/lists.input';

@Injectable()
export class ListsService {
  constructor(@Inject(Database) private readonly db: Database) {}

  async createList(actor: Actor, input: z.infer<typeof createListSchema>) {
    const { members, teamAccess, key: requestedKey, ...fields } = input;
    return this.db.$transaction(async tx => {
      await requireWorkspacePermission(tx, actor, 'CREATE_PROJECTS');
      const last = await tx.project.aggregate({ where: { workspaceId: actor.workspaceId }, _max: { position: true } });
      if (requestedKey) {
        const duplicate = await tx.project.findFirst({ where: { workspaceId: actor.workspaceId, key: requestedKey } });
        if (duplicate) throw new ConflictException(`Project key “${requestedKey}” is already in use.`);
      }
      const key = requestedKey ?? await suggestProjectKey(tx, actor.workspaceId, fields.name);
      const workspaceRoles = await tx.projectRoleDefinition.findMany({
        where: { workspaceId: actor.workspaceId },
        select: { id: true, key: true, permissions: true },
      });
      const roleById = new Map(workspaceRoles.map(r => [r.id, r]));
      const roleByKey = new Map(workspaceRoles.map(r => [r.key, r]));

      const grants = new Map<string, { role: 'VIEWER' | 'EDITOR'; roleId: string | null }>();
      if (members?.length) {
        for (const member of members) {
          if (member.userId === actor.id) continue;
          await requireWorkspaceMember(tx, actor, member.userId);
          const target = await tx.user.findUnique({ where: { id: member.userId }, select: { role: true } });
          if (target?.role === 'OWNER') continue;
          if (member.roleId) {
            const def = roleById.get(member.roleId);
            if (!def) throw new BadRequestException('Invalid project role.');
            grants.set(member.userId, { role: legacyRoleForPermissions(def.permissions), roleId: def.id });
          } else {
            const fallbackKey = member.role ?? 'VIEWER';
            const def = roleByKey.get(fallbackKey);
            grants.set(member.userId, { role: fallbackKey, roleId: def?.id ?? null });
          }
        }
      }
      if (actor.role !== 'OWNER') {
        const leadRole = roleByKey.get('ADMIN');
        grants.set(actor.id, { role: 'EDITOR', roleId: leadRole?.id ?? null });
      }
      const accessCreate = [...grants.entries()].map(([userId, grant]) => ({
        userId,
        role: grant.role,
        roleId: grant.roleId,
      }));

      const teamGrants: { teamId: string; roleId: string }[] = [];
      if (teamAccess?.length) {
        const seenTeams = new Set<string>();
        for (const grant of teamAccess) {
          if (seenTeams.has(grant.teamId)) continue;
          seenTeams.add(grant.teamId);
          const team = await tx.team.findFirst({
            where: { id: grant.teamId, workspaceId: actor.workspaceId, archivedAt: null },
            select: { id: true },
          });
          if (!team) throw new BadRequestException('Choose an active workspace team.');
          if (!roleById.has(grant.roleId)) throw new BadRequestException('Invalid project role.');
          teamGrants.push({ teamId: team.id, roleId: grant.roleId });
        }
      }

      return tx.project.create({
        data: {
          ...fields,
          key,
          workspaceId: actor.workspaceId,
          position: (last._max.position ?? 0) + 1,
          access: accessCreate.length ? { create: accessCreate } : undefined,
          teamAccess: teamGrants.length ? { createMany: { data: teamGrants } } : undefined,
        },
      });
    });
  }

  async updateList(actor: Actor, id: string, input: z.infer<typeof updateListSchema>) {
    const { archived, ...fields } = input;
    return this.db.$transaction(async tx => {
      const existing = await requireProject(tx, actor, id, 'MANAGE_PROJECT');
      if (fields.key && fields.key !== existing.key) {
        const conflict = await tx.project.findFirst({
          where: { workspaceId: actor.workspaceId, key: fields.key, id: { not: id } },
        });
        if (conflict) throw new ConflictException(`Project key “${fields.key}” is already in use.`);
      }
      const updated = await tx.project.update({
        where: { id },
        data: { ...fields, archivedAt: archived === undefined ? undefined : archived ? new Date() : null },
      });
      if (fields.key && fields.key !== existing.key) {
        await tx.$executeRaw`
          UPDATE "Task" SET "issueKey" = ${fields.key} || '-' || "issueNumber"::text
          WHERE "projectId" = ${id}`;
      }
      return updated;
    });
  }

  async share(actor: Actor, id: string, userId: string, body: z.infer<typeof shareSchema>) {
    await requireProject(this.db, actor, id, 'MANAGE_MEMBERS');
    await requireWorkspaceMember(this.db, actor, userId);
    const target = await this.db.user.findUnique({ where: { id: userId }, select: { role: true } });
    if (target?.role === 'OWNER') throw new ForbiddenException('Workspace owners always have full project access.');
    if (body.roleId) {
      const roleDef = await this.db.projectRoleDefinition.findFirst({
        where: { id: body.roleId, workspaceId: actor.workspaceId },
      });
      if (!roleDef) throw new BadRequestException('Choose a valid project role.');
      const legacyRole = legacyRoleForPermissions(roleDef.permissions);
      await this.db.projectAccess.upsert({
        where: { projectId_userId: { projectId: id, userId } },
        create: { projectId: id, userId, role: legacyRole, roleId: roleDef.id },
        update: { role: legacyRole, roleId: roleDef.id },
      });
    } else if (body.role) {
      const roleId = await defaultProjectRoleId(this.db, actor.workspaceId, body.role);
      await this.db.projectAccess.upsert({
        where: { projectId_userId: { projectId: id, userId } },
        create: { projectId: id, userId, role: body.role, roleId },
        update: { role: body.role, roleId },
      });
    } else {
      await this.db.projectAccess.deleteMany({ where: { projectId: id, userId } });
    }
    return { saved: true };
  }

  async setWorkflow(
    actor: Actor,
    id: string,
    body: z.infer<typeof setProjectWorkflowSchema>,
  ) {
    return this.db.$transaction(async tx => {
      await requireProject(tx, actor, id, 'MANAGE_PROJECT');
      const targetWf = body.workflowId
        ? await tx.workflow.findFirst({
            where: { id: body.workflowId, workspaceId: actor.workspaceId },
            include: { statuses: { where: { archivedAt: null }, orderBy: [{ position: 'asc' }] } },
          })
        : await tx.workflow.findFirst({
            where: { workspaceId: actor.workspaceId, isDefault: true },
            include: { statuses: { where: { archivedAt: null }, orderBy: [{ position: 'asc' }] } },
          });
      if (!targetWf || !targetWf.statuses.length) {
        throw new BadRequestException('Target workflow must have at least one active status.');
      }

      const defaultStatus =
        targetWf.statuses.find(s => s.id === targetWf.defaultStatusId) ?? targetWf.statuses[0]!;
      const doneStatus = targetWf.statuses.find(s => s.isComplete) ?? defaultStatus;
      const inProgressStatus =
        targetWf.statuses.find(s => s.category === 'IN_PROGRESS') ?? defaultStatus;

      const projectTasks = await tx.task.findMany({
        where: { projectId: id },
        select: { id: true, statusId: true, status: { select: { nameKey: true, category: true, isComplete: true } } },
      });
      const validIds = new Set(targetWf.statuses.map(s => s.id));
      const byNameKey = new Map(targetWf.statuses.map(s => [s.nameKey, s]));
      for (const task of projectTasks) {
        if (validIds.has(task.statusId)) continue;
        const matched = byNameKey.get(task.status.nameKey);
        const targetStatus =
          matched ??
          (task.status.isComplete
            ? doneStatus
            : task.status.category === 'IN_PROGRESS'
              ? inProgressStatus
              : defaultStatus);
        await tx.task.update({
          where: { id: task.id },
          data: {
            statusId: targetStatus.id,
            completedAt: targetStatus.isComplete ? new Date() : null,
          },
        });
      }

      await tx.boardColumn.deleteMany({ where: { projectId: id } });
      return tx.project.update({
        where: { id },
        data: { workflowId: body.workflowId ?? null },
      });
    });
  }

  async setBoardColumns(
    actor: Actor,
    id: string,
    body: z.infer<typeof setBoardColumnsSchema>,
  ) {
    return this.db.$transaction(async tx => {
      const project = await requireProject(tx, actor, id, 'MANAGE_PROJECT');
      const wf = project.workflowId
        ? await tx.workflow.findFirst({ where: { id: project.workflowId, workspaceId: actor.workspaceId } })
        : await tx.workflow.findFirst({ where: { workspaceId: actor.workspaceId, isDefault: true } });
      const activeStatuses = await tx.workflowStatus.findMany({
        where: { workspaceId: actor.workspaceId, archivedAt: null, ...(wf ? { workflowId: wf.id } : {}) },
        select: { id: true },
      });
      const allowed = new Set(activeStatuses.map(s => s.id));
      for (const col of body.columns) {
        for (const sid of col.statusIds) {
          if (!allowed.has(sid)) {
            throw new BadRequestException('Every mapped status must belong to this project’s workflow.');
          }
        }
      }
      await tx.boardColumn.deleteMany({ where: { projectId: id } });
      await tx.boardColumn.createMany({
        data: body.columns.map((col, position) => ({
          projectId: id,
          name: col.name,
          statusIds: [...new Set(col.statusIds)],
          wipLimit: col.wipLimit ?? null,
          position,
        })),
      });
      return tx.boardColumn.findMany({
        where: { projectId: id },
        orderBy: [{ position: 'asc' }],
      });
    });
  }

  async shareTeam(actor: Actor, id: string, teamId: string, body: z.infer<typeof shareTeamSchema>) {
    await requireProject(this.db, actor, id, 'MANAGE_MEMBERS');
    const team = await this.db.team.findFirst({
      where: { id: teamId, workspaceId: actor.workspaceId, archivedAt: null },
      select: { id: true },
    });
    if (!team) throw new BadRequestException('Choose an active workspace team.');
    if (body.roleId) {
      const roleDef = await this.db.projectRoleDefinition.findFirst({
        where: { id: body.roleId, workspaceId: actor.workspaceId },
        select: { id: true },
      });
      if (!roleDef) throw new BadRequestException('Choose a valid project role.');
      await this.db.projectTeamAccess.upsert({
        where: { projectId_teamId: { projectId: id, teamId } },
        create: { projectId: id, teamId, roleId: roleDef.id },
        update: { roleId: roleDef.id },
      });
    } else {
      await this.db.projectTeamAccess.deleteMany({ where: { projectId: id, teamId } });
    }
    return { saved: true };
  }

  reorderTasks(actor: Actor, id: string, body: z.infer<typeof reorderTasksSchema>) {
    const { taskId, anchorId, direction } = body;
    if (taskId === anchorId) throw new BadRequestException('Choose a different issue.');
    return this.db.$transaction(async tx => {
      const project = await requireProject(tx, actor, id, true);
      if (project.archivedAt) throw new BadRequestException('Restore the project before reordering issues.');
      await requireTask(tx, actor, taskId);
      await requireTask(tx, actor, anchorId);
      await lockProjectOrder(tx, id);
      const rows = await taskIdsInOrder(tx, id);
      const ordered = rows.filter(value => value !== taskId);
      const index = ordered.indexOf(anchorId);
      if (index < 0 || ordered.length === rows.length) throw new BadRequestException('Both issues must belong to this project.');
      ordered.splice(index + (direction === 'after' ? 1 : 0), 0, taskId);
      await saveTaskOrder(tx, id, ordered);
      await activity(tx, taskId, actor.id, 'project.reordered');
      return { saved: true };
    });
  }

  // ── Sprints ────────────────────────────────────────────────────────────────
  async listSprints(actor: Actor, projectId: string) {
    await requireProject(this.db, actor, projectId);
    const sprints = await this.db.sprint.findMany({
      where: { projectId },
      orderBy: [{ state: 'asc' }, { createdAt: 'desc' }],
      include: {
        tasks: {
          where: { archivedAt: null, draft: false },
          select: { id: true, estimatedMinutes: true, status: { select: { isComplete: true } } },
        },
      },
    });
    return sprints.map(({ tasks, ...sprint }) => ({
      ...sprint,
      totalCount: tasks.length,
      completedCount: tasks.filter(t => t.status.isComplete).length,
      estimatedMinutes: tasks.reduce((sum, t) => sum + (t.estimatedMinutes ?? 0), 0),
    }));
  }

  async createSprint(actor: Actor, projectId: string, input: z.infer<typeof createSprintSchema>) {
    await requireProject(this.db, actor, projectId, 'MANAGE_SPRINTS_RELEASES');
    if (input.startDate && input.endDate && input.startDate > input.endDate) {
      throw new BadRequestException('Sprint end date must be on or after the start date.');
    }
    return this.db.sprint.create({
      data: {
        projectId,
        name: input.name,
        goal: input.goal ?? '',
        startDate: input.startDate ?? null,
        endDate: input.endDate ?? null,
      },
    });
  }

  async updateSprint(actor: Actor, projectId: string, sprintId: string, input: z.infer<typeof updateSprintSchema>) {
    return this.db.$transaction(async tx => {
      await requireProject(tx, actor, projectId, 'MANAGE_SPRINTS_RELEASES');
      const existing = await tx.sprint.findFirst({ where: { id: sprintId, projectId } });
      if (!existing) throw new NotFoundException('Sprint not found.');
      const start = input.startDate === undefined ? existing.startDate : input.startDate;
      const end = input.endDate === undefined ? existing.endDate : input.endDate;
      if (start && end && start > end) {
        throw new BadRequestException('Sprint end date must be on or after the start date.');
      }
      if (input.state === 'ACTIVE' && existing.state !== 'ACTIVE') {
        const anotherActive = await tx.sprint.findFirst({
          where: { projectId, state: 'ACTIVE', id: { not: sprintId } },
        });
        if (anotherActive) throw new ConflictException(`Complete or close “${anotherActive.name}” before starting another sprint.`);
      }
      return tx.sprint.update({
        where: { id: sprintId },
        data: {
          ...input,
          completedAt: input.state === 'COMPLETED' ? existing.completedAt ?? new Date() : input.state ? null : undefined,
        },
      });
    });
  }

  async completeSprint(actor: Actor, projectId: string, sprintId: string, body: z.infer<typeof completeSprintSchema>) {
    return this.db.$transaction(async tx => {
      await requireProject(tx, actor, projectId, 'MANAGE_SPRINTS_RELEASES');
      const sprint = await tx.sprint.findFirst({ where: { id: sprintId, projectId } });
      if (!sprint) throw new NotFoundException('Sprint not found.');
      let nextSprintId: string | null = body.targetSprintId ?? null;
      if (nextSprintId) {
        if (nextSprintId === sprintId) throw new BadRequestException('Choose a different sprint for open issues.');
        const target = await tx.sprint.findFirst({ where: { id: nextSprintId, projectId, state: { not: 'COMPLETED' } } });
        if (!target) throw new BadRequestException('Target sprint is unavailable.');
        nextSprintId = target.id;
      }
      await tx.task.updateMany({
        where: { projectId, sprintId, archivedAt: null, status: { isComplete: false } },
        data: { sprintId: nextSprintId },
      });
      return tx.sprint.update({
        where: { id: sprintId },
        data: { state: 'COMPLETED', completedAt: new Date() },
      });
    });
  }

  async deleteSprint(actor: Actor, projectId: string, sprintId: string) {
    await requireProject(this.db, actor, projectId, 'MANAGE_SPRINTS_RELEASES');
    const deleted = await this.db.sprint.deleteMany({ where: { id: sprintId, projectId } });
    if (!deleted.count) throw new NotFoundException('Sprint not found.');
    return { deleted: true };
  }

  // ── Releases ───────────────────────────────────────────────────────────────
  async listReleases(actor: Actor, projectId: string) {
    await requireProject(this.db, actor, projectId);
    const releases = await this.db.release.findMany({
      where: { projectId },
      orderBy: [{ status: 'desc' }, { releaseDate: 'asc' }, { createdAt: 'desc' }],
      include: {
        tasks: {
          where: { archivedAt: null, draft: false },
          select: { id: true, status: { select: { isComplete: true, nameKey: true } } },
        },
      },
    });
    return releases.map(({ tasks, ...release }) => ({
      ...release,
      totalCount: tasks.length,
      completedCount: tasks.filter(t => t.status.isComplete).length,
      openCount: tasks.filter(t => !t.status.isComplete).length,
    }));
  }

  async createRelease(actor: Actor, projectId: string, input: z.infer<typeof createReleaseSchema>) {
    await requireProject(this.db, actor, projectId, 'MANAGE_SPRINTS_RELEASES');
    if (input.startDate && input.releaseDate && input.startDate > input.releaseDate) {
      throw new BadRequestException('Release date must be on or after the start date.');
    }
    return this.db.release.create({
      data: {
        projectId,
        name: input.name,
        description: input.description ?? '',
        startDate: input.startDate ?? null,
        releaseDate: input.releaseDate ?? null,
      },
    });
  }

  async updateRelease(actor: Actor, projectId: string, releaseId: string, input: z.infer<typeof updateReleaseSchema>) {
    await requireProject(this.db, actor, projectId, 'MANAGE_SPRINTS_RELEASES');
    const existing = await this.db.release.findFirst({ where: { id: releaseId, projectId } });
    if (!existing) throw new NotFoundException('Release not found.');
    const start = input.startDate === undefined ? existing.startDate : input.startDate;
    const rel = input.releaseDate === undefined ? existing.releaseDate : input.releaseDate;
    if (start && rel && start > rel) {
      throw new BadRequestException('Release date must be on or after the start date.');
    }
    return this.db.release.update({
      where: { id: releaseId },
      data: {
        ...input,
        releasedAt: input.status === 'RELEASED' ? existing.releasedAt ?? new Date() : input.status ? null : undefined,
      },
    });
  }

  async deleteRelease(actor: Actor, projectId: string, releaseId: string) {
    await requireProject(this.db, actor, projectId, 'MANAGE_SPRINTS_RELEASES');
    const deleted = await this.db.release.deleteMany({ where: { id: releaseId, projectId } });
    if (!deleted.count) throw new NotFoundException('Release not found.');
    return { deleted: true };
  }
}
