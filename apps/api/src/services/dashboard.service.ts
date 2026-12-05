import { Inject, Injectable } from '@nestjs/common';
import type { IssueType } from '@prisma/client';
import { Database } from '../db/database';
import type { Actor } from '../models/actor';
import { requireProject } from '../repositories/access.repository';
import { dashboardMetrics } from '../repositories/dashboard.repository';
import { localDate, offsetDate, reminderAt } from '../utils/dates';

const issueTypesOrder: IssueType[] = ['EPIC', 'STORY', 'TASK', 'BUG', 'SUBTASK'];

@Injectable()
export class DashboardService {
  constructor(@Inject(Database) private readonly db: Database) {}

  async dashboard(actor: Actor, projectId?: string, days = 14) {
    if (projectId) await requireProject(this.db, actor, projectId);
    const windowDays = Math.min(30, Math.max(7, days));
    const today = localDate(new Date(), actor.timezone);
    const soonEnd = offsetDate(today, 7);
    const startAt = reminderAt(offsetDate(today, -(windowDays - 1)) + 'T00:00', actor.timezone);
    const [open, overdue, blocked, completed, byStatus, completedRows, createdRows, openTasks, dueSoon, unassigned, byTypeRows] =
      await dashboardMetrics(this.db, actor, today, soonEnd, startAt, projectId);

    const trend = Array.from({ length: windowDays }, (_, index) => ({
      date: offsetDate(today, index - (windowDays - 1)),
      count: 0,
      created: 0,
    }));
    const dates = new Map(trend.map(point => [point.date, point]));
    const seenCompleted = new Set<string>();
    for (const { taskId, createdAt } of completedRows) {
      const day = localDate(createdAt, actor.timezone);
      const dedupe = `${taskId}:${day}`;
      if (seenCompleted.has(dedupe)) continue;
      seenCompleted.add(dedupe);
      const date = dates.get(day);
      if (date) date.count++;
    }
    for (const { createdAt } of createdRows) {
      const date = dates.get(localDate(createdAt, actor.timezone));
      if (date) date.created++;
    }

    const overdueMap = new Map<string, { id: string | null; name: string; count: number }>();
    const workloadMap = new Map<string, { id: string | null; name: string; open: number; overdue: number }>();
    const priorityCounts: Record<'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW', number> = {
      CRITICAL: 0,
      HIGH: 0,
      MEDIUM: 0,
      LOW: 0,
    };

    for (const row of openTasks) {
      priorityCounts[row.priority]++;
      const key = row.assignee?.id ?? 'unassigned';
      const workload = workloadMap.get(key) ?? {
        id: row.assignee?.id ?? null,
        name: row.assignee?.name ?? 'Unassigned',
        open: 0,
        overdue: 0,
      };
      workload.open++;
      if (row.dueDate && row.dueDate < today) {
        workload.overdue++;
        const entry = overdueMap.get(key) ?? {
          id: row.assignee?.id ?? null,
          name: row.assignee?.name ?? 'Unassigned',
          count: 0,
        };
        entry.count++;
        overdueMap.set(key, entry);
      }
      workloadMap.set(key, workload);
    }

    const typeCountMap = new Map(byTypeRows.map(row => [row.issueType, row._count._all]));
    const total = open + completed;
    const completionPct = total > 0 ? Math.round((completed / total) * 100) : 0;

    return {
      open,
      overdue,
      blocked,
      completed,
      dueSoon,
      unassigned,
      completionPct,
      byStatus: byStatus.map(row => ({ id: row.statusId, count: row._count._all })),
      byPriority: (['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'] as const).map(priority => ({
        priority,
        count: priorityCounts[priority],
      })),
      byIssueType: issueTypesOrder.map(issueType => ({
        issueType,
        count: typeCountMap.get(issueType) ?? 0,
      })),
      trend,
      overdueByAssignee: [...overdueMap.values()].sort((a, b) => b.count - a.count),
      assigneeWorkload: [...workloadMap.values()].sort((a, b) => b.open - a.open || b.overdue - a.overdue),
    };
  }
}
