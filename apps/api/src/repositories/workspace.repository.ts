import type { Transaction } from '../db/database';
import { person, type Actor } from '../models/actor';
import { PROJECT_PERMISSIONS } from '../models/permissions';
import { sanitizeIntegration } from '../services/monitoring.service';
import { actorWorkspacePermissions, projectScope, taskScope } from './access.repository';

export async function readWorkspace(db: Transaction, actor: Actor) {
  const [
    workspace,
    workspacePermissions,
    workflows,
    allActiveStatuses,
    rawProjects,
    knowledgeBases,
    teams,
    projectRoles,
    automations,
    monitoringIntegrations,
    users,
    settings,
    filters,
    drafts,
    archived,
    myOpen,
    openByProject,
  ] = await Promise.all([
    db.workspace.findUniqueOrThrow({
      where: { id: actor.workspaceId },
      select: {
        id: true,
        name: true,
        slug: true,
        publicUrl: true,
        brandColor: true,
        logoUrl: true,
        defaultStatusId: true,
        adminPermissions: true,
        memberPermissions: true,
      },
    }),
    actorWorkspacePermissions(db, actor),
    db.workflow.findMany({
      where: { workspaceId: actor.workspaceId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
      include: {
        statuses: { where: { archivedAt: null }, orderBy: [{ position: 'asc' }, { id: 'asc' }] },
        transitions: { orderBy: [{ position: 'asc' }] },
        _count: { select: { projects: true } },
      },
    }),
    db.workflowStatus.findMany({
      where: { workspaceId: actor.workspaceId, archivedAt: null },
      orderBy: [{ position: 'asc' }, { id: 'asc' }],
    }),
    db.project.findMany({
      where: projectScope(actor),
      orderBy: [{ pinned: 'desc' }, { position: 'asc' }, { id: 'asc' }],
      include: {
        access: {
          include: {
            user: { select: person },
            roleDef: { select: { id: true, key: true, name: true, color: true, permissions: true } },
          },
        },
        teamAccess: {
          where: { team: { archivedAt: null } },
          include: {
            team: { select: { id: true, name: true, key: true, color: true } },
            roleDef: { select: { id: true, key: true, name: true, color: true, permissions: true } },
          },
        },
        boardColumns: { orderBy: [{ position: 'asc' }] },
        sprints: {
          where: { state: { not: 'COMPLETED' } },
          orderBy: [{ state: 'desc' }, { createdAt: 'asc' }],
        },
        releases: {
          where: { status: { not: 'ARCHIVED' } },
          orderBy: [{ status: 'desc' }, { createdAt: 'desc' }],
        },
      },
    }),
    db.knowledgeBase.findMany({
      where: { workspaceId: actor.workspaceId, archivedAt: null },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      include: {
        projects: {
          where: { project: { ...projectScope(actor), archivedAt: null } },
          select: { project: { select: { id: true, key: true, name: true, color: true } } },
        },
        teams: {
          where: { team: { archivedAt: null } },
          select: { team: { select: { id: true, name: true, key: true, color: true } } },
        },
        _count: { select: { articles: { where: { archivedAt: null } } } },
      },
    }),
    db.team.findMany({
      where: { workspaceId: actor.workspaceId, archivedAt: null },
      orderBy: [{ name: 'asc' }],
      include: {
        lead: { select: person },
        members: {
          include: { user: { select: { ...person, role: true } } },
          orderBy: { joinedAt: 'asc' },
        },
        _count: {
          select: {
            projectAccess: true,
            knowledgeAccess: true,
            tasks: { where: { archivedAt: null, draft: false } },
          },
        },
      },
    }),
    db.projectRoleDefinition.findMany({
      where: { workspaceId: actor.workspaceId },
      orderBy: [{ position: 'asc' }, { name: 'asc' }],
    }),
    db.automationRule.findMany({
      where: { workspaceId: actor.workspaceId },
      orderBy: [{ createdAt: 'desc' }],
    }),
    db.monitoringIntegration.findMany({
      where: { workspaceId: actor.workspaceId },
      orderBy: [{ createdAt: 'desc' }],
      include: {
        project: { select: { id: true, name: true, key: true, color: true } },
        _count: { select: { alerts: true } },
      },
    }),
    db.user.findMany({ where: { workspaceId: actor.workspaceId }, select: { ...person, role: true }, orderBy: { name: 'asc' } }),
    db.user.findUniqueOrThrow({ where: { id: actor.id }, select: { notificationPrefs: true } }),
    db.savedFilter.findMany({ where: { userId: actor.id }, orderBy: { name: 'asc' } }),
    db.task.count({ where: { ...taskScope(actor), archivedAt: null, draft: true } }),
    db.task.count({ where: { ...taskScope(actor), archivedAt: { not: null } } }),
    db.task.count({
      where: {
        ...taskScope(actor),
        archivedAt: null,
        draft: false,
        status: { isComplete: false },
        OR: [{ assigneeId: actor.id }, { creatorId: actor.id, assigneeId: null }],
      },
    }),
    db.task.groupBy({
      by: ['projectId'],
      where: {
        project: projectScope(actor),
        ...taskScope(actor),
        archivedAt: null,
        draft: false,
        status: { isComplete: false },
      },
      _count: { _all: true },
    }),
  ]);
  const defaultWorkflow = workflows.find(wf => wf.isDefault) ?? workflows[0];
  const statuses = defaultWorkflow?.statuses.length ? defaultWorkflow.statuses : allActiveStatuses;

  const myTeamIds = new Set(
    teams.filter(team => team.members.some(member => member.userId === actor.id)).map(team => team.id),
  );
  const projectCounts = new Map(openByProject.map(row => [row.projectId, row._count._all]));
  const projects = rawProjects.map(project => {
    let myPermissions: string[];
    if (actor.role === 'OWNER') {
      myPermissions = [...PROJECT_PERMISSIONS];
    } else {
      const granted = new Set<string>();
      for (const entry of project.access) {
        if (entry.userId !== actor.id) continue;
        if (entry.roleDef) {
          for (const perm of entry.roleDef.permissions) granted.add(perm);
        } else if (entry.role === 'EDITOR') {
          for (const perm of ['BROWSE_PROJECT', 'CREATE_ISSUES', 'EDIT_ISSUES', 'TRANSITION_ISSUES', 'MANAGE_SPRINTS_RELEASES']) {
            granted.add(perm);
          }
        } else {
          granted.add('BROWSE_PROJECT');
        }
      }
      for (const entry of project.teamAccess) {
        if (!myTeamIds.has(entry.teamId)) continue;
        for (const perm of entry.roleDef.permissions) granted.add(perm);
      }
      myPermissions = [...granted];
    }
    return {
      ...project,
      openCount: projectCounts.get(project.id) ?? 0,
      myPermissions,
    };
  });
  return {
    actor,
    workspace,
    workspacePermissions,
    statuses,
    workflows,
    automations: workspacePermissions.includes('MANAGE_WORKSPACE') ? automations : [],
    monitoringIntegrations: workspacePermissions.includes('MANAGE_WORKSPACE')
      ? monitoringIntegrations.map(sanitizeIntegration)
      : [],
    projects,
    knowledgeBases,
    teams,
    projectRoles,
    users,
    settings,
    filters,
    counts: { drafts, archived, myOpen },
  };
}
