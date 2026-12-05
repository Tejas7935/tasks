import type { Workspace } from '../../types/workspace'
import { hasProjectPermission, hasWorkspacePermission } from '../../utils/permissions'

export type TourStep = {
  id: string
  target?: string
  title: string
  description: string
  badge?: string
  highlights?: string[]
  placement?: 'right' | 'bottom' | 'left' | 'center'
}

export function tourStorageKey(workspaceId: string, userId: string): string {
  return `tasks_product_tour_v1:${workspaceId}:${userId}`
}

export function hasCompletedTour(workspaceId: string, userId: string): boolean {
  try {
    return localStorage.getItem(tourStorageKey(workspaceId, userId)) === 'done'
  } catch {
    return false
  }
}

export function markTourCompleted(workspaceId: string, userId: string): void {
  try {
    localStorage.setItem(tourStorageKey(workspaceId, userId), 'done')
  } catch {
    // Ignore storage quota errors
  }
}

export function clearTourCompleted(workspaceId: string, userId: string): void {
  try {
    localStorage.removeItem(tourStorageKey(workspaceId, userId))
  } catch {
    // Ignore storage quota errors
  }
}

export function buildTourSteps(data: Workspace): TourStep[] {
  const isOwner = data.actor.role === 'OWNER'
  const roleLabel =
    data.actor.role === 'OWNER'
      ? 'Workspace Owner'
      : data.actor.role === 'ADMIN'
        ? 'Workspace Admin'
        : 'Member'

  const canCreateProjects = isOwner || hasWorkspacePermission(data, 'CREATE_PROJECTS')
  const canViewDashboard = isOwner || hasWorkspacePermission(data, 'VIEW_DASHBOARD')
  const canManageWorkspace = isOwner || hasWorkspacePermission(data, 'MANAGE_WORKSPACE')
  const canManageMembers = isOwner || hasWorkspacePermission(data, 'MANAGE_MEMBERS_TEAMS')

  const activeProjects = data.projects.filter(p => !p.archivedAt)
  const canCreateIssuesAnywhere = activeProjects.some(p => hasProjectPermission(data, p, 'CREATE_ISSUES'))
  const canEditIssuesAnywhere = activeProjects.some(p => hasProjectPermission(data, p, 'EDIT_ISSUES'))
  const canTransitionAnywhere = activeProjects.some(p => hasProjectPermission(data, p, 'TRANSITION_ISSUES'))
  const canManageSprintsAnywhere = activeProjects.some(p =>
    hasProjectPermission(data, p, 'MANAGE_SPRINTS_RELEASES'),
  )

  const capabilityList: string[] = [
    ...(canCreateIssuesAnywhere ? ['Create issues & subtasks'] : []),
    ...(canEditIssuesAnywhere ? ['Edit fields, dates & backlog order'] : []),
    ...(canTransitionAnywhere ? ['Move issues across workflow statuses'] : []),
    ...(canManageSprintsAnywhere ? ['Manage Sprints & Releases'] : []),
    ...(canCreateProjects ? ['Create new Projects'] : []),
    ...(canViewDashboard ? ['View Executive Dashboard'] : []),
    ...(canManageMembers ? ['Manage Teams & Invite Members'] : []),
    ...(canManageWorkspace ? ['Configure Workflows, Automations & Branding'] : []),
    ...(isOwner ? ['Control Workspace Permission Matrix'] : []),
  ]

  if (!capabilityList.length) {
    capabilityList.push('Browse assigned projects & docs', 'Comment, watch & log work', 'Manage your personal profile & inbox')
  }

  const steps: TourStep[] = [
    {
      id: 'welcome',
      title: `Welcome to ${data.workspace.name}`,
      badge: `Your Role: ${roleLabel}`,
      description:
        'Let’s take a quick 30-second tour tailored specifically to your role and permissions so you can see everything you have access to.',
      highlights: capabilityList.slice(0, 6),
      placement: 'center',
    },
    {
      id: 'work',
      target: '[data-tour="nav-mine"]',
      title: 'Your Work, Weekly Plan & Archive',
      badge: 'Personal Workspace',
      description:
        'Start in Your Work for issues assigned to you, created by you, or watched—plus quick date buckets, This Week focus, Completed items, Drafts, and Archive.',
      placement: 'right',
    },
    {
      id: 'projects',
      target: '[data-tour="nav-projects"]',
      title: `Projects & Delivery Boards (${activeProjects.length})`,
      badge: canCreateProjects ? 'Can Create Projects' : `${activeProjects.length} Accessible`,
      description: canCreateProjects
        ? 'Open any project for Kanban boards with Swimlanes & WIP limits, Backlog & Sprints, Releases, and Timeline calendar—or click + to create a new project.'
        : `You currently have access to ${activeProjects.length} ${activeProjects.length === 1 ? 'project' : 'projects'}. Open a project to view boards, sprints, releases, and track work.`,
      highlights: [
        ...(canTransitionAnywhere ? ['Drag issues across workflow columns'] : ['View issue progress & details']),
        ...(canManageSprintsAnywhere ? ['Plan Sprints & Releases'] : []),
      ],
      placement: 'right',
    },
    {
      id: 'knowledge',
      target: '[data-tour="nav-kb"]',
      title: 'Knowledge Bases & Documentation',
      badge: 'Docs & Specs',
      description:
        'Read and collaborate on structured project docs, specs, and team runbooks linked directly to issues and sprints.',
      placement: 'right',
    },
    {
      id: 'teams',
      target: '[data-tour="nav-teams"]',
      title: canManageMembers ? 'Teams & Member Routing' : 'Teams & Timesheets',
      badge: canManageMembers ? 'Can Manage Teams' : 'Directory',
      description: canManageMembers
        ? 'Organize teammates into Teams with a designated Lead to grant bulk project access, filter Kanban swimlanes, and power automated assignments.'
        : 'Browse workspace teams, see team leads and project memberships, and track logged time in Timesheet.',
      placement: 'right',
    },
  ]

  if (canViewDashboard) {
    steps.push({
      id: 'dashboard',
      target: '[data-tour="nav-dashboard"]',
      title: 'Executive Dashboard & Metrics',
      badge: 'Permission: View Dashboard',
      description:
        'Monitor cross-project velocity, 14-day creation vs completion throughput, team workload breakdowns, and overdue risks.',
      placement: 'right',
    })
  }

  if (canManageWorkspace) {
    steps.push({
      id: 'library',
      target: '[data-tour="nav-library"]',
      title: 'Templates & Bulk Import',
      badge: 'Permission: Manage Workspace',
      description:
        'Spin up projects faster from reusable issue/project blueprints or import tasks in bulk via CSV and Excel spreadsheets.',
      placement: 'right',
    })
  }

  if (canManageWorkspace || canManageMembers) {
    const adminAreas = [
      ...(canManageWorkspace ? ['Branding & Custom URL'] : []),
      ...(canManageWorkspace ? ['Workflows, Transitions & Validators'] : []),
      ...(canManageWorkspace ? ['Automation Rules'] : []),
      ...(canManageMembers ? ['Members & Invitations'] : []),
      ...(isOwner || canManageWorkspace ? ['Roles & Permission Matrix'] : []),
    ]
    steps.push({
      id: 'settings',
      target: '[data-tour="nav-settings"]',
      title: 'Workspace Settings & Governance',
      badge: `${roleLabel} Access`,
      description:
        'Configure only the administrative areas unlocked by your role:',
      highlights: adminAreas,
      placement: 'right',
    })
  }

  steps.push({
    id: 'search',
    target: '[data-tour="topbar-search"]',
    title: 'Instant Global Search (⌘K)',
    badge: 'Productivity',
    description:
      'Jump to any issue by key (e.g. GEN-1), summary, comment, or attachment from anywhere using the search bar or pressing ⌘K / Ctrl+K.',
    placement: 'bottom',
  })

  steps.push({
    id: 'profile',
    target: '[data-tour="topbar-account"]',
    title: 'My Profile, Notifications & Replay Tour',
    badge: 'Your Account',
    description:
      'Open your account menu anytime to upload your avatar, set your timezone, tailor email/inbox notification preferences, or replay this tour.',
    placement: 'left',
  })

  return steps
}
