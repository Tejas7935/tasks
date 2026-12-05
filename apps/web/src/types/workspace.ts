import type { KnowledgeBaseSummary } from './knowledge';
import type { Filters, IssueType } from './tasks';

export type WorkspaceRole = 'OWNER' | 'ADMIN' | 'MEMBER';
export type WorkspacePermission =
  | 'MANAGE_WORKSPACE'
  | 'MANAGE_MEMBERS_TEAMS'
  | 'VIEW_DASHBOARD'
  | 'CREATE_PROJECTS';
export type ProjectPermission =
  | 'BROWSE_PROJECT'
  | 'CREATE_ISSUES'
  | 'EDIT_ISSUES'
  | 'TRANSITION_ISSUES'
  | 'MANAGE_SPRINTS_RELEASES'
  | 'MANAGE_MEMBERS'
  | 'MANAGE_PROJECT';

export type Person = { id: string; name: string; email: string; role?: WorkspaceRole; avatarUrl?: string | null }
export type Account = Person & { workspaceId: string | null; role: WorkspaceRole; timezone: string }
export type Actor = Account & { workspaceId: string }
export type StatusCategory = 'TODO' | 'IN_PROGRESS' | 'DONE'
export type Status = {
  id: string;
  name: string;
  color: string;
  category?: StatusCategory;
  workflowId?: string | null;
  isComplete: boolean;
  allowedTypes: IssueType[];
}

export type WorkflowTransitionDef = {
  id: string;
  workflowId: string;
  name: string;
  fromStatusId: string;
  toStatusId: string;
  allowedRoleKeys: string[];
  requireAssignee: boolean;
  requireDueDate: boolean;
  requireEstimate: boolean;
  requireOpenSubtasksDone: boolean;
  requireBlockersResolved: boolean;
  requireResolution: boolean;
  promptComment: boolean;
  position: number;
}

export type WorkflowDef = {
  id: string;
  workspaceId: string;
  name: string;
  description: string;
  isDefault: boolean;
  defaultStatusId: string | null;
  enforceTransitions: boolean;
  statuses: Status[];
  transitions: WorkflowTransitionDef[];
  _count?: { projects: number };
}

export type BoardColumnDef = {
  id: string;
  projectId: string;
  name: string;
  statusIds: string[];
  wipLimit: number | null;
  position: number;
}

export type SwimlaneMode = 'NONE' | 'ASSIGNEE' | 'EPIC' | 'TEAM' | 'PRIORITY'

export type AutomationTriggerType = 'STATUS_CHANGED' | 'TASK_CREATED'
export type AutomationActionType =
  | 'ASSIGN_TEAM_LEAD'
  | 'SET_PRIORITY'
  | 'ADD_TAG'
  | 'AUTO_CLOSE_PARENT'
  | 'WEBHOOK'

export type AutomationRuleDef = {
  id: string;
  workspaceId: string;
  projectId: string | null;
  name: string;
  enabled: boolean;
  triggerType: AutomationTriggerType;
  triggerStatusId: string | null;
  actionType: AutomationActionType;
  actionConfig: {
    priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
    tag?: string;
    webhookUrl?: string;
  };
  createdAt: string;
}

export type MonitoringProvider = 'SENTRY' | 'DATADOG' | 'LOGROCKET'

export type MonitoringIntegrationDef = {
  id: string;
  workspaceId: string;
  projectId: string;
  provider: MonitoringProvider;
  name: string;
  enabled: boolean;
  webhookSecret: string;
  hasApiToken: boolean;
  externalBaseUrl: string | null;
  externalOrgSlug: string | null;
  externalProjectSlug: string | null;
  autoCreateBugs: boolean;
  autoResolveSync: boolean;
  defaultAssigneeId: string | null;
  lastSyncedAt: string | null;
  createdAt: string;
  updatedAt: string;
  project: Pick<Project, 'id' | 'name' | 'key' | 'color'>;
  _count?: { alerts: number };
}

export type SprintState = 'PLANNED' | 'ACTIVE' | 'COMPLETED'
export type Sprint = {
  id: string;
  projectId: string;
  name: string;
  goal: string;
  state: SprintState;
  startDate: string | null;
  endDate: string | null;
  completedAt: string | null;
  totalCount?: number;
  completedCount?: number;
  estimatedMinutes?: number;
}

export type ReleaseStatus = 'UNRELEASED' | 'RELEASED' | 'ARCHIVED'
export type Release = {
  id: string;
  projectId: string;
  name: string;
  description: string;
  status: ReleaseStatus;
  startDate: string | null;
  releaseDate: string | null;
  releasedAt: string | null;
  totalCount?: number;
  completedCount?: number;
  openCount?: number;
}

export type ProjectRoleDef = {
  id: string;
  workspaceId: string;
  name: string;
  key: string;
  description: string;
  color: string;
  permissions: ProjectPermission[];
  isSystem: boolean;
  position: number;
}

export type TeamSummary = {
  id: string;
  workspaceId: string;
  name: string;
  key: string;
  description: string;
  color: string;
  leadId: string | null;
  archivedAt: string | null;
  createdAt: string;
  lead: Person | null;
  members: { teamId: string; userId: string; joinedAt: string; user: Person }[];
  _count?: { projectAccess: number; knowledgeAccess: number; tasks: number };
}

export type Project = {
  id: string; name: string; key: string; description: string; color: string; pinned: boolean; position: number;
  archivedAt: string | null; openCount?: number;
  workflowId?: string | null;
  swimlaneMode?: SwimlaneMode;
  boardColumns?: BoardColumnDef[];
  access: {
    user: Person;
    role: 'VIEWER' | 'EDITOR';
    roleId?: string | null;
    roleDef?: Pick<ProjectRoleDef, 'id' | 'key' | 'name' | 'color' | 'permissions'> | null;
  }[];
  teamAccess?: {
    teamId: string;
    team: Pick<TeamSummary, 'id' | 'name' | 'key' | 'color'>;
    roleId: string;
    roleDef: Pick<ProjectRoleDef, 'id' | 'key' | 'name' | 'color' | 'permissions'>;
  }[];
  myPermissions?: ProjectPermission[];
  sprints?: Sprint[];
  releases?: Release[];
}
export type WorkspaceCounts = { drafts: number; archived: number; myOpen: number }
export type Workspace = {
  actor: Actor;
  workspace: {
    id: string;
    name: string;
    slug?: string | null;
    publicUrl?: string | null;
    brandColor?: string;
    logoUrl?: string | null;
    defaultStatusId: string;
    adminPermissions?: WorkspacePermission[];
    memberPermissions?: WorkspacePermission[];
  };
  workspacePermissions?: WorkspacePermission[];
  statuses: Status[];
  workflows?: WorkflowDef[];
  automations?: AutomationRuleDef[];
  monitoringIntegrations?: MonitoringIntegrationDef[];
  projects: Project[];
  knowledgeBases?: KnowledgeBaseSummary[];
  teams?: TeamSummary[];
  projectRoles?: ProjectRoleDef[];
  users: Person[];
  settings: { notificationPrefs: Record<string, boolean> };
  filters: { id: string; name: string; filters: Filters }[];
  counts?: WorkspaceCounts;
}
