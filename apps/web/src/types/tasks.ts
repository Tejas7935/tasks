import type { Person, Project, Release, Sprint, Status, TeamSummary } from './workspace';

export type Priority = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'
export type IssueType = 'EPIC' | 'STORY' | 'TASK' | 'BUG' | 'SUBTASK'
export type Frequency = 'DAILY' | 'WEEKLY' | 'MONTHLY'
export type Relationship = 'all' | 'assigned' | 'created' | 'watching'

export type LinkedIssueRef = {
  id: string;
  issueKey: string;
  issueType: IssueType;
  title: string;
  archivedAt?: string | null;
  status: Pick<Status, 'id' | 'name' | 'color' | 'isComplete'>;
}

export type WorklogEntry = {
  id: string;
  taskId: string;
  userId: string;
  user: Person;
  loggedOn: string;
  minutes: number;
  note: string;
  createdAt: string;
}

export type TimesheetResponse = {
  startDate: string;
  endDate: string;
  today: string;
  days: string[];
  entries: {
    user: Person;
    task: {
      id: string;
      issueKey: string;
      issueType: IssueType;
      title: string;
      project: Pick<Project, 'id' | 'name' | 'key' | 'color'>;
    };
    totalMinutes: number;
    daily: Record<string, number>;
    items: { id: string; loggedOn: string; minutes: number; note: string }[];
  }[];
  totalsByDay: Record<string, number>;
  grandTotalMinutes: number;
}

export type Task = {
  id: string;
  projectId: string;
  project: Pick<Project, 'id' | 'name' | 'key' | 'color' | 'archivedAt'>;
  linkedProjects?: { project: Pick<Project, 'id' | 'name' | 'key' | 'color' | 'archivedAt'> }[];
  sprintId: string | null;
  sprint?: Pick<Sprint, 'id' | 'name' | 'state' | 'startDate' | 'endDate'> | null;
  releaseId: string | null;
  release?: Pick<Release, 'id' | 'name' | 'status' | 'releaseDate'> | null;
  issueNumber: number;
  issueKey: string;
  issueType: IssueType;
  title: string;
  description: string;
  statusId: string;
  status: Status;
  priority: Priority;
  startDate: string | null;
  dueDate: string | null;
  archivedAt: string | null;
  inProgressAt?: string | null;
  completedAt: string | null;
  resolution?: string | null;
  tags: string[];
  creator: Person;
  assignee: Person | null;
  assigneeId: string | null;
  teamId?: string | null;
  team?: Pick<TeamSummary, 'id' | 'name' | 'key' | 'color'> | null;
  draft: boolean;
  parentId: string | null;
  parent?: (LinkedIssueRef & { epic?: Omit<LinkedIssueRef, 'issueType'> | null }) | null;
  epicId: string | null;
  epic?: LinkedIssueRef | null;
  estimatedMinutes: number | null;
  actualMinutes: number | null;
  position: number;
  version: number;
  _count: { comments: number; files: number; subtasks?: number; epicChildren?: number };
}

export type SubtaskSummary = {
  id: string;
  issueKey: string;
  issueType: IssueType;
  title: string;
  dueDate: string | null;
  priority: Priority;
  assignee: Person | null;
  status: Pick<Status, 'id' | 'name' | 'color' | 'isComplete'>;
}

export type LinkedArticleRef = {
  article: {
    id: string;
    articleKey: string;
    title: string;
    draft: boolean;
    updatedAt: string;
    knowledgeBase: { id: string; key: string; name: string; color: string };
  };
};

export type MonitoringAlertRef = {
  id: string;
  provider: 'SENTRY' | 'DATADOG' | 'LOGROCKET' | string;
  externalIssueId: string;
  externalShortId: string | null;
  externalUrl: string | null;
  environment: string | null;
  releaseVersion: string | null;
  level: string;
  culprit: string | null;
  stackTrace: string;
  occurrenceCount: number;
  affectedUsers: number;
  firstSeenAt: string;
  lastSeenAt: string;
  externalStatus: 'UNRESOLVED' | 'RESOLVED' | 'IGNORED' | string;
  lastSyncedAt: string | null;
  syncError: string | null;
  integration?: {
    id: string;
    name: string;
    provider: string;
    autoResolveSync: boolean;
    externalBaseUrl: string | null;
  } | null;
};

export type TaskDetails = Task & {
  canEdit: boolean;
  canTransition?: boolean;
  canShare: boolean;
  subtasks: SubtaskSummary[];
  epicChildren: SubtaskSummary[];
  blockedBy: { blocker: LinkedIssueRef }[];
  blocks: { blocked: LinkedIssueRef }[];
  watchers: { user: Person }[];
  worklogs: WorklogEntry[];
  linkedArticles?: LinkedArticleRef[];
  monitoringAlerts?: MonitoringAlertRef[];
  reminders: { id: string; nextAt: string | null; frequency: Frequency | null; endsAt: string | null }[];
  recurrence: { frequency: Frequency; nextOn: string; endsOn: string | null } | null;
}

export type Filters = {
  q?: string;
  statusId?: string;
  statusIds?: string[];
  priority?: string;
  priorities?: Priority[];
  issueType?: IssueType;
  issueTypes?: IssueType[];
  tag?: string;
  tags?: string[];
  projectId?: string;
  sprintId?: string;
  releaseId?: string;
  epicId?: string;
  assigneeId?: string;
  teamId?: string;
  relationship?: Relationship;
  dueFrom?: string;
  dueTo?: string;
  startFrom?: string;
  startTo?: string;
  scope?: string;
  sort?: string;
  offset?: number;
  limit?: number;
}

export type TaskPage = { items: Task[]; total: number }

export type MyTasksResponse = {
  today: string;
  total: number;
  sections: {
    overdue: Task[];
    dueToday: Task[];
    dueThisWeek: Task[];
    upcoming: Task[];
    unscheduled: Task[];
    awaitingMe: Task[];
  };
}

export type MyStats = {
  closedThisWeek: number;
  onTimePct: number;
  overdueCount: number;
  openCount: number;
  dueTodayCount: number;
  weeklyTarget: number;
}

export type DashboardData = {
  open: number;
  overdue: number;
  blocked: number;
  completed: number;
  dueSoon: number;
  unassigned: number;
  completionPct: number;
  byStatus: { id: string; count: number }[];
  byPriority: { priority: Priority; count: number }[];
  byIssueType: { issueType: IssueType; count: number }[];
  trend: { date: string; count: number; created: number }[];
  overdueByAssignee: { id: string | null; name: string; count: number }[];
  assigneeWorkload: { id: string | null; name: string; open: number; overdue: number }[];
}
