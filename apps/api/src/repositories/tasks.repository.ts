import { Inject, Injectable } from '@nestjs/common';
import type { IssueType, Prisma } from '@prisma/client';
import { Database, type Transaction } from '../db/database';
import { person, type Actor } from '../models/actor';
import { localDate, offsetDate, reminderAt, startOfWeek } from '../utils/dates';
import type { MyTasksFilter, TaskFilter } from '../validators/task.input';
import { projectScope, requireTask, taskKeyOrIdWhere, taskScope } from './access.repository';

export function taskInclude(actor: Actor) {
  return {
    status: true,
    creator: { select: person },
    assignee: { select: person },
    team: { select: { id: true, name: true, key: true, color: true } },
    project: { select: { id: true, name: true, key: true, color: true, archivedAt: true } },
    linkedProjects: {
      where: { project: { ...projectScope(actor), archivedAt: null } },
      orderBy: { createdAt: 'asc' },
      select: { project: { select: { id: true, name: true, key: true, color: true, archivedAt: true } } },
    },
    sprint: { select: { id: true, name: true, state: true, startDate: true, endDate: true } },
    release: { select: { id: true, name: true, status: true, releaseDate: true } },
    epic: {
      select: {
        id: true,
        issueKey: true,
        issueType: true,
        title: true,
        archivedAt: true,
        status: { select: { id: true, name: true, color: true, isComplete: true } },
      },
    },
    parent: {
      select: {
        id: true,
        issueKey: true,
        issueType: true,
        title: true,
        archivedAt: true,
        status: { select: { id: true, name: true, color: true, isComplete: true } },
        epic: {
          select: {
            id: true,
            issueKey: true,
            title: true,
            status: { select: { id: true, name: true, color: true, isComplete: true } },
          },
        },
      },
    },
    _count: {
      select: {
        comments: { where: { deletedAt: null } },
        files: { where: { readyAt: { not: null }, removedAt: null } },
        subtasks: { where: { archivedAt: null } },
        epicChildren: { where: { archivedAt: null } },
      },
    },
  } satisfies Prisma.TaskInclude;
}

function relationshipFilter(actor: Actor, relationship?: 'all' | 'assigned' | 'created' | 'watching'): Prisma.TaskWhereInput[] {
  if (!relationship || relationship === 'all') return [];
  if (relationship === 'assigned') return [{ assigneeId: actor.id }];
  if (relationship === 'created') return [{ creatorId: actor.id }];
  return [{ watchers: { some: { userId: actor.id } } }];
}

function sharedAttributeFilters(actor: Actor, input: {
  q?: string; statusId?: string; statusIds?: string[]; priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  priorities?: ('LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL')[]; issueType?: IssueType; issueTypes?: IssueType[];
  tag?: string; tags?: string[]; projectId?: string; sprintId?: string; releaseId?: string; epicId?: string;
  assigneeId?: string; teamId?: string; relationship?: 'all' | 'assigned' | 'created' | 'watching';
  dueFrom?: string; dueTo?: string; startFrom?: string; startTo?: string;
}): Prisma.TaskWhereInput[] {
  const search = input.q ? { contains: input.q, mode: 'insensitive' as const } : undefined;
  const statusList = input.statusIds?.length ? input.statusIds : input.statusId ? [input.statusId] : [];
  const priorityList = input.priorities?.length ? input.priorities : input.priority ? [input.priority] : [];
  const typeList = input.issueTypes?.length ? input.issueTypes : input.issueType ? [input.issueType] : [];
  const tagList = input.tags?.length ? input.tags : input.tag ? [input.tag] : [];
  return [
    ...(input.projectId
      ? [{
          OR: [
            { projectId: input.projectId, project: { ...projectScope(actor), archivedAt: null } },
            { linkedProjects: { some: { projectId: input.projectId, project: { ...projectScope(actor), archivedAt: null } } } },
          ],
        }]
      : []),
    ...(input.sprintId === 'backlog' ? [{ sprintId: null }] : input.sprintId ? [{ sprintId: input.sprintId }] : []),
    ...(input.releaseId === 'none' ? [{ releaseId: null }] : input.releaseId ? [{ releaseId: input.releaseId }] : []),
    ...(input.epicId === 'none' ? [{ epicId: null }] : input.epicId ? [{ epicId: input.epicId }] : []),
    ...(statusList.length ? [{ statusId: { in: statusList } }] : []),
    ...(priorityList.length ? [{ priority: { in: priorityList } }] : []),
    ...(typeList.length ? [{ issueType: { in: typeList } }] : []),
    ...(tagList.length ? [{ tags: { hasSome: tagList } }] : []),
    ...(input.assigneeId === 'unassigned' ? [{ assigneeId: null }] : input.assigneeId ? [{ assigneeId: input.assigneeId }] : []),
    ...(input.teamId === 'none' ? [{ teamId: null }] : input.teamId ? [{ teamId: input.teamId }] : []),
    ...relationshipFilter(actor, input.relationship),
    ...(input.dueFrom || input.dueTo ? [{ dueDate: { ...(input.dueFrom ? { gte: input.dueFrom } : {}), ...(input.dueTo ? { lte: input.dueTo } : {}) } }] : []),
    ...(input.startFrom || input.startTo ? [{ startDate: { ...(input.startFrom ? { gte: input.startFrom } : {}), ...(input.startTo ? { lte: input.startTo } : {}) } }] : []),
    ...(search ? [{
      OR: [
        { id: input.q },
        { issueKey: search },
        { title: search },
        { description: search },
        { comments: { some: { deletedAt: null, body: search } } },
        { files: { some: { fileName: search, removedAt: null, readyAt: { not: null } } } },
      ],
    }] : []),
  ];
}

export function taskFilters(actor: Actor, input: TaskFilter): Prisma.TaskWhereInput {
  const today = localDate(new Date(), actor.timezone);
  const mineOr: Prisma.TaskWhereInput[] = [
    { assigneeId: actor.id },
    { creatorId: actor.id, assigneeId: null },
    ...(input.relationship && input.relationship !== 'all' ? [{ creatorId: actor.id }, { watchers: { some: { userId: actor.id } } }] : []),
  ];
  return {
    AND: [
      taskScope(actor),
      { archivedAt: input.scope === 'archive' ? { not: null } : null },
      ...(input.scope === 'all' || input.scope === 'archive' ? [] : [{ draft: input.scope === 'drafts' }]),
      ...(input.scope === 'mine' || input.scope === 'week' ? [{ OR: mineOr }] : []),
      ...(input.scope === 'completed' ? [{ status: { isComplete: true } }] : []),
      ...(input.scope === 'week' ? [{ OR: [
        { startDate: { gte: today, lte: offsetDate(today, 6) } },
        { dueDate: { gte: today, lte: offsetDate(today, 6) } },
        { dueDate: { lt: today }, status: { isComplete: false } },
      ] }] : []),
      ...sharedAttributeFilters(actor, input),
    ],
  };
}

@Injectable()
export class TasksRepository {
  constructor(@Inject(Database) private readonly db: Database) {}

  async query(actor: Actor, input: TaskFilter) {
    const where = taskFilters(actor, input);
    const orderBy: Prisma.TaskOrderByWithRelationInput[] = input.sort === 'manual' && input.projectId
      ? [{ position: 'asc' }, { id: 'asc' }]
      : input.sort === 'title' ? [{ title: 'asc' }]
        : input.sort === 'due' ? [{ dueDate: { sort: 'asc', nulls: 'last' } }]
          : input.sort === 'priority' ? [{ priority: 'desc' }, { dueDate: { sort: 'asc', nulls: 'last' } }]
            : [{ createdAt: 'desc' }];
    const [items, total] = await Promise.all([
      this.db.task.findMany({ where, include: taskInclude(actor), orderBy: [...orderBy, { id: 'asc' }], skip: input.offset, take: input.limit }),
      this.db.task.count({ where }),
    ]);
    return { items, total };
  }

  async myTasks(actor: Actor, input: MyTasksFilter) {
    const today = localDate(new Date(), actor.timezone);
    const endOfWeek = offsetDate(today, 6);
    const personOr: Prisma.TaskWhereInput[] = input.relationship === 'assigned'
      ? [{ assigneeId: actor.id }]
      : input.relationship === 'created'
        ? [{ creatorId: actor.id }]
        : input.relationship === 'watching'
          ? [{ watchers: { some: { userId: actor.id } } }]
          : [{ assigneeId: actor.id }, { creatorId: actor.id }, { watchers: { some: { userId: actor.id } } }];

    const items = await this.db.task.findMany({
      where: {
        AND: [
          taskScope(actor),
          { archivedAt: null, draft: false, status: { isComplete: false } },
          { OR: personOr },
          ...sharedAttributeFilters(actor, { ...input, relationship: undefined }),
        ],
      },
      include: taskInclude(actor),
      orderBy: [{ dueDate: { sort: 'asc', nulls: 'last' } }, { priority: 'desc' }, { createdAt: 'desc' }],
      take: 300,
    });

    const overdue: typeof items = [];
    const dueToday: typeof items = [];
    const dueThisWeek: typeof items = [];
    const upcoming: typeof items = [];
    const unscheduled: typeof items = [];
    const awaitingMe: typeof items = [];

    for (const task of items) {
      const isMine = task.assigneeId === actor.id || (task.assigneeId === null && task.creatorId === actor.id);
      if (!isMine && task.creatorId === actor.id && task.assigneeId && task.assigneeId !== actor.id) {
        awaitingMe.push(task);
        if (input.relationship === 'all') continue;
      }
      if (!task.dueDate) unscheduled.push(task);
      else if (task.dueDate < today) overdue.push(task);
      else if (task.dueDate === today) dueToday.push(task);
      else if (task.dueDate <= endOfWeek) dueThisWeek.push(task);
      else upcoming.push(task);
    }

    return { today, sections: { overdue, dueToday, dueThisWeek, upcoming, unscheduled, awaitingMe }, total: items.length };
  }

  async myStats(actor: Actor) {
    const today = localDate(new Date(), actor.timezone);
    const weekStart = startOfWeek(today);
    const weekStartAt = reminderAt(weekStart + 'T00:00', actor.timezone);
    const mineBase: Prisma.TaskWhereInput = {
      AND: [
        taskScope(actor),
        { archivedAt: null, draft: false },
        { OR: [{ assigneeId: actor.id }, { creatorId: actor.id, assigneeId: null }] },
      ],
    };

    const [openCount, overdueCount, dueTodayCount, closedRows] = await Promise.all([
      this.db.task.count({ where: { ...mineBase, status: { isComplete: false } } }),
      this.db.task.count({ where: { ...mineBase, status: { isComplete: false }, dueDate: { lt: today } } }),
      this.db.task.count({ where: { ...mineBase, status: { isComplete: false }, dueDate: today } }),
      this.db.task.findMany({
        where: { ...mineBase, status: { isComplete: true }, completedAt: { gte: weekStartAt } },
        select: { dueDate: true, completedAt: true },
      }),
    ]);

    const closedThisWeek = closedRows.length;
    const onTimeCount = closedRows.filter(row => {
      if (!row.dueDate || !row.completedAt) return true;
      return localDate(row.completedAt, actor.timezone) <= row.dueDate;
    }).length;
    const onTimePct = closedThisWeek > 0 ? Math.round((onTimeCount / closedThisWeek) * 100) : 100;

    return { closedThisWeek, onTimePct, overdueCount, openCount, dueTodayCount, weeklyTarget: 8 };
  }

  async distinctTags(actor: Actor) {
    const rows = await this.db.task.findMany({
      where: { ...taskScope(actor), archivedAt: null, tags: { isEmpty: false } },
      select: { tags: true },
      take: 500,
    });
    const unique = new Set<string>();
    for (const row of rows) {
      for (const tag of row.tags) unique.add(tag);
    }
    return { items: [...unique].sort((a, b) => a.localeCompare(b)) };
  }

  async detail(actor: Actor, id: string) {
    const childSelect = {
      id: true,
      issueKey: true,
      issueType: true,
      title: true,
      dueDate: true,
      priority: true,
      assignee: { select: person },
      status: { select: { id: true, name: true, color: true, isComplete: true } },
    } satisfies Prisma.TaskSelect;

    const linkSelect = {
      id: true,
      issueKey: true,
      issueType: true,
      title: true,
      status: { select: { id: true, name: true, color: true, isComplete: true } },
    } satisfies Prisma.TaskSelect;

    const task = await this.db.task.findFirst({
      where: { ...taskKeyOrIdWhere(id), ...taskScope(actor) },
      include: {
        ...taskInclude(actor),
        subtasks: {
          where: { ...taskScope(actor), archivedAt: null },
          orderBy: { createdAt: 'asc' },
          select: childSelect,
        },
        epicChildren: {
          where: { ...taskScope(actor), archivedAt: null },
          orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
          select: childSelect,
        },
        blockedBy: {
          where: { blocker: taskScope(actor) },
          include: { blocker: { select: linkSelect } },
        },
        blocks: {
          where: { blocked: taskScope(actor) },
          include: { blocked: { select: linkSelect } },
        },
        watchers: { include: { user: { select: person } } },
        recurrence: true,
        reminders: { where: { userId: actor.id }, orderBy: { nextAt: 'asc' } },
        worklogs: { orderBy: [{ loggedOn: 'desc' }, { createdAt: 'desc' }], include: { user: { select: person } } },
        linkedArticles: {
          where: {
            article: {
              archivedAt: null,
              knowledgeBase: { archivedAt: null },
              ...(actor.role === 'OWNER' ? {} : { OR: [{ draft: false }, { authorId: actor.id }] }),
            },
          },
          orderBy: { createdAt: 'asc' },
          select: {
            article: {
              select: {
                id: true,
                articleKey: true,
                title: true,
                draft: true,
                updatedAt: true,
                knowledgeBase: { select: { id: true, key: true, name: true, color: true } },
              },
            },
          },
        },
        monitoringAlerts: {
          orderBy: { lastSeenAt: 'desc' },
          include: {
            integration: {
              select: { id: true, name: true, provider: true, autoResolveSync: true, externalBaseUrl: true },
            },
          },
        },
      },
    });
    if (!task) await requireTask(this.db, actor, id);
    const [writable, transitionable] = await Promise.all([
      this.db.task.count({ where: { id: task!.id, ...taskScope(actor, 'EDIT_ISSUES') } }),
      this.db.task.count({ where: { id: task!.id, ...taskScope(actor, 'TRANSITION_ISSUES') } }),
    ]);
    return {
      ...task!,
      canEdit: !!writable,
      canTransition: !!transitionable,
      canShare: actor.role === 'OWNER' || task?.creatorId === actor.id,
    };
  }

  byId(db: Transaction, actor: Actor, id: string) {
    return db.task.findUniqueOrThrow({ where: { id }, include: taskInclude(actor) });
  }

  create(db: Transaction, actor: Actor, data: Prisma.TaskUncheckedCreateInput) {
    return db.task.create({ data, include: taskInclude(actor) });
  }

  updateVersion(db: Transaction, id: string, version: number, data: Prisma.TaskUncheckedUpdateManyInput) {
    return db.task.updateMany({
      where: { id, version },
      data: { ...data, version: { increment: 1 } },
    });
  }

  setArchived(db: Transaction, id: string, archived: boolean) {
    return db.task.update({ where: { id }, data: { archivedAt: archived ? new Date() : null, version: { increment: 1 } } });
  }

  deleteDraft(db: Transaction, id: string) {
    return db.task.delete({ where: { id } });
  }

  async dependencyWouldCycle(db: Transaction, id: string, blockerId: string) {
    const [cycle] = await db.$queryRaw<{ found: boolean }[]>`
      WITH RECURSIVE reachable(id) AS (SELECT ${id}::text UNION SELECT d."blockedId" FROM "Dependency" d JOIN reachable r ON r.id = d."blockerId")
      SELECT EXISTS (SELECT 1 FROM reachable WHERE id = ${blockerId}) AS "found"`;
    return cycle?.found ?? false;
  }
}

export function lockDependencies(db: Transaction) {
  return db.$executeRaw`SELECT pg_advisory_xact_lock(42002)`;
}
