import type { Prisma } from '@prisma/client';
import type { Transaction } from '../db/database';
import type { Actor } from '../models/actor';
import { projectScope, taskScope } from './access.repository';

export function dashboardMetrics(db: Transaction, actor: Actor, today: string, soonEnd: string, startAt: Date, projectId?: string) {
  const visible: Prisma.TaskWhereInput = {
    ...taskScope(actor),
    archivedAt: null,
    draft: false,
    ...(projectId ? { projectId, project: { ...projectScope(actor), archivedAt: null } } : {}),
  };
  return Promise.all([
    db.task.count({ where: { ...visible, status: { isComplete: false } } }),
    db.task.count({ where: { ...visible, status: { isComplete: false }, dueDate: { lt: today } } }),
    db.task.count({
      where: {
        ...visible,
        status: { isComplete: false },
        blockedBy: { some: { blocker: { archivedAt: null, status: { isComplete: false } } } },
      },
    }),
    db.task.count({ where: { ...visible, status: { isComplete: true } } }),
    db.task.groupBy({ where: visible, by: ['statusId'], _count: { _all: true } }),
    db.activity.findMany({
      where: { task: visible, type: 'task.completed', createdAt: { gte: startAt } },
      select: { taskId: true, createdAt: true },
    }),
    db.task.findMany({
      where: { ...visible, createdAt: { gte: startAt } },
      select: { createdAt: true },
    }),
    db.task.findMany({
      where: { ...visible, status: { isComplete: false } },
      select: { dueDate: true, priority: true, issueType: true, assignee: { select: { id: true, name: true } } },
    }),
    db.task.count({
      where: { ...visible, status: { isComplete: false }, dueDate: { gte: today, lte: soonEnd } },
    }),
    db.task.count({
      where: { ...visible, status: { isComplete: false }, assigneeId: null },
    }),
    db.task.groupBy({ where: visible, by: ['issueType'], _count: { _all: true } }),
  ]);
}
