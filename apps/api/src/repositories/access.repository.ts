import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { IssueType, Prisma } from '@prisma/client';
import type { Transaction } from '../db/database';
import type { Actor } from '../models/actor';
import {
  DEFAULT_ADMIN_WORKSPACE_PERMISSIONS,
  DEFAULT_MEMBER_WORKSPACE_PERMISSIONS,
  WORKSPACE_PERMISSIONS,
  type ProjectPermission,
  type WorkspacePermission,
} from '../models/permissions';

export async function actorWorkspacePermissions(
  db: Transaction,
  actor: Actor,
): Promise<WorkspacePermission[]> {
  if (!actor.workspaceId) return [];
  if (actor.role === 'OWNER') return [...WORKSPACE_PERMISSIONS];
  const workspace = await db.workspace.findUnique({
    where: { id: actor.workspaceId },
    select: { adminPermissions: true, memberPermissions: true },
  });
  if (!workspace) return [];
  if (actor.role === 'ADMIN') {
    return (workspace.adminPermissions as WorkspacePermission[]) ?? [...DEFAULT_ADMIN_WORKSPACE_PERMISSIONS];
  }
  return (workspace.memberPermissions as WorkspacePermission[]) ?? [...DEFAULT_MEMBER_WORKSPACE_PERMISSIONS];
}

export async function hasWorkspacePermission(
  db: Transaction,
  actor: Actor,
  permission: WorkspacePermission,
): Promise<boolean> {
  const permissions = await actorWorkspacePermissions(db, actor);
  return permissions.includes(permission);
}

export async function requireWorkspacePermission(
  db: Transaction,
  actor: Actor,
  permission: WorkspacePermission,
): Promise<void> {
  if (!(await hasWorkspacePermission(db, actor, permission))) {
    throw new ForbiddenException('You do not have workspace permission for this action.');
  }
}

function toProjectPermission(permissionOrWrite: boolean | ProjectPermission): ProjectPermission {
  if (typeof permissionOrWrite === 'string') return permissionOrWrite;
  return permissionOrWrite ? 'EDIT_ISSUES' : 'BROWSE_PROJECT';
}

function legacyAllowsPermission(permission: ProjectPermission): Prisma.ProjectAccessWhereInput {
  if (permission === 'BROWSE_PROJECT') return { roleId: null };
  if (
    permission === 'CREATE_ISSUES' ||
    permission === 'EDIT_ISSUES' ||
    permission === 'TRANSITION_ISSUES' ||
    permission === 'MANAGE_SPRINTS_RELEASES'
  ) {
    return { roleId: null, role: 'EDITOR' };
  }
  return { projectId: '__never__' };
}

export function projectScope(
  actor: Actor,
  permissionOrWrite: boolean | ProjectPermission = false,
): Prisma.ProjectWhereInput {
  if (actor.role === 'OWNER') return { workspaceId: actor.workspaceId };
  const permission = toProjectPermission(permissionOrWrite);
  return {
    workspaceId: actor.workspaceId,
    OR: [
      {
        access: {
          some: {
            userId: actor.id,
            OR: [
              legacyAllowsPermission(permission),
              { roleDef: { permissions: { has: permission } } },
            ],
          },
        },
      },
      {
        teamAccess: {
          some: {
            team: {
              archivedAt: null,
              members: { some: { userId: actor.id } },
            },
            roleDef: { permissions: { has: permission } },
          },
        },
      },
    ],
  };
}

export function taskKeyOrIdWhere(idOrKey: string): Prisma.TaskWhereInput {
  return { OR: [{ id: idOrKey }, { issueKey: idOrKey.toUpperCase() }] };
}

export function taskScope(
  actor: Actor,
  permissionOrWrite: boolean | ProjectPermission = false,
): Prisma.TaskWhereInput {
  if (actor.role === 'OWNER') return { workspaceId: actor.workspaceId };
  const permission = toProjectPermission(permissionOrWrite);
  const canReadOnly = permission === 'BROWSE_PROJECT';
  return {
    workspaceId: actor.workspaceId,
    OR: [
      { creatorId: actor.id },
      { assigneeId: actor.id, draft: false },
      {
        draft: false,
        project: { ...projectScope(actor, permission), archivedAt: null },
      },
      ...(canReadOnly
        ? [{
            draft: false,
            linkedProjects: { some: { project: { ...projectScope(actor, false), archivedAt: null } } },
          }]
        : []),
    ],
  };
}

export async function requireTask(
  db: Transaction,
  actor: Actor,
  idOrKey: string,
  permissionOrWrite: boolean | ProjectPermission = false,
) {
  const task = await db.task.findFirst({
    where: { ...taskKeyOrIdWhere(idOrKey), ...taskScope(actor, permissionOrWrite) },
    include: { status: true },
  });
  if (!task) throw new NotFoundException('Issue unavailable.');
  return task;
}

export async function requireProject(
  db: Transaction,
  actor: Actor,
  id: string,
  permissionOrWrite: boolean | ProjectPermission = false,
) {
  const project = await db.project.findFirst({ where: { id, ...projectScope(actor, permissionOrWrite) } });
  if (!project) throw new NotFoundException('Project unavailable.');
  return project;
}

export async function defaultProject(
  db: Transaction,
  actor: Actor,
  permissionOrWrite: boolean | ProjectPermission = 'CREATE_ISSUES',
) {
  const project = await db.project.findFirst({
    where: { ...projectScope(actor, permissionOrWrite), archivedAt: null },
    orderBy: [{ pinned: 'desc' }, { position: 'asc' }, { id: 'asc' }],
  });
  if (!project) throw new BadRequestException('Create a project first before adding issues.');
  return project;
}

export async function resolveProjectWorkflow(
  db: Transaction,
  actor: Actor,
  projectId?: string,
) {
  let workflowId: string | null = null;
  if (projectId) {
    const project = await db.project.findFirst({
      where: { id: projectId, workspaceId: actor.workspaceId },
      select: { workflowId: true },
    });
    workflowId = project?.workflowId ?? null;
  }
  if (workflowId) {
    const custom = await db.workflow.findFirst({
      where: { id: workflowId, workspaceId: actor.workspaceId },
    });
    if (custom) return custom;
  }
  return db.workflow.findFirst({
    where: { workspaceId: actor.workspaceId, isDefault: true },
  });
}

export async function actorProjectRoleKeys(
  db: Transaction,
  actor: Actor,
  projectId: string,
): Promise<string[]> {
  if (actor.role === 'OWNER') return ['OWNER', 'ADMIN', 'EDITOR', 'CONTRIBUTOR', 'VIEWER'];
  const keys = new Set<string>();
  const [direct, teamGrants] = await Promise.all([
    db.projectAccess.findUnique({
      where: { projectId_userId: { projectId, userId: actor.id } },
      select: { role: true, roleDef: { select: { key: true } } },
    }),
    db.projectTeamAccess.findMany({
      where: {
        projectId,
        team: { archivedAt: null, members: { some: { userId: actor.id } } },
      },
      select: { roleDef: { select: { key: true } } },
    }),
  ]);
  if (direct) {
    keys.add(direct.roleDef?.key ?? direct.role);
  }
  for (const grant of teamGrants) {
    keys.add(grant.roleDef.key);
  }
  return [...keys];
}

export async function activeStatus(
  db: Transaction,
  actor: Actor,
  id?: string,
  issueType?: IssueType,
  projectId?: string,
) {
  const workflow = await resolveProjectWorkflow(db, actor, projectId);
  if (id) {
    const status = await db.workflowStatus.findFirst({
      where: {
        id,
        workspaceId: actor.workspaceId,
        archivedAt: null,
        ...(workflow ? { workflowId: workflow.id } : {}),
      },
    });
    if (!status) throw new BadRequestException('Choose an active workflow status for this project.');
    if (issueType && !status.allowedTypes.includes(issueType)) {
      throw new BadRequestException(`Status “${status.name}” is not enabled for ${issueType.toLowerCase()} issues.`);
    }
    return status;
  }
  const defaultId =
    workflow?.defaultStatusId ??
    (await db.workspace.findUniqueOrThrow({ where: { id: actor.workspaceId }, select: { defaultStatusId: true } })).defaultStatusId;
  const preferred = defaultId
    ? await db.workflowStatus.findFirst({
        where: {
          id: defaultId,
          workspaceId: actor.workspaceId,
          archivedAt: null,
          ...(workflow ? { workflowId: workflow.id } : {}),
        },
      })
    : null;
  if (preferred && (!issueType || preferred.allowedTypes.includes(issueType))) return preferred;
  const fallback = await db.workflowStatus.findFirst({
    where: {
      workspaceId: actor.workspaceId,
      archivedAt: null,
      ...(workflow ? { workflowId: workflow.id } : {}),
      ...(issueType ? { allowedTypes: { has: issueType } } : {}),
    },
    orderBy: [{ position: 'asc' }, { id: 'asc' }],
  });
  if (!fallback) throw new BadRequestException('No active workflow status is enabled for this issue type.');
  return fallback;
}

export async function requireWorkspaceMember(db: Transaction, actor: Actor, userId: string) {
  if (!await db.user.count({ where: { id: userId, workspaceId: actor.workspaceId } })) {
    throw new BadRequestException('Choose a workspace member.');
  }
}

export async function defaultProjectRoleId(
  db: Transaction,
  workspaceId: string,
  key: 'ADMIN' | 'EDITOR' | 'CONTRIBUTOR' | 'VIEWER',
): Promise<string | null> {
  const roleDef = await db.projectRoleDefinition.findFirst({
    where: { workspaceId, key },
    select: { id: true },
  });
  return roleDef?.id ?? null;
}
