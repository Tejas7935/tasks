import type { IssueType, Task } from '../types/tasks'
import type { Project, Status, WorkflowDef, WorkflowTransitionDef, Workspace } from '../types/workspace'

export function getProjectWorkflow(data: Workspace, projectId?: string | null): WorkflowDef | undefined {
  const workflows = data.workflows ?? []
  if (!workflows.length) return undefined
  if (projectId) {
    const project = data.projects.find(p => p.id === projectId)
    if (project?.workflowId) {
      const custom = workflows.find(wf => wf.id === project.workflowId)
      if (custom) return custom
    }
  }
  return workflows.find(wf => wf.isDefault) ?? workflows[0]
}

export function getProjectStatuses(
  data: Workspace,
  projectId?: string | null,
  issueType?: IssueType,
): Status[] {
  const wf = getProjectWorkflow(data, projectId)
  const base = wf?.statuses?.length ? wf.statuses : data.statuses
  if (!issueType) return base
  const filtered = base.filter(s => !s.allowedTypes?.length || s.allowedTypes.includes(issueType))
  return filtered.length ? filtered : base
}

export function getDefaultStatusForProject(
  data: Workspace,
  projectId?: string | null,
  issueType?: IssueType,
): string {
  const wf = getProjectWorkflow(data, projectId)
  const statuses = getProjectStatuses(data, projectId, issueType)
  if (wf?.defaultStatusId && statuses.some(s => s.id === wf.defaultStatusId)) {
    return wf.defaultStatusId
  }
  if (statuses.some(s => s.id === data.workspace.defaultStatusId)) {
    return data.workspace.defaultStatusId
  }
  return statuses[0]?.id ?? data.workspace.defaultStatusId
}

export function actorRoleKeysForProject(data: Workspace, projectId: string): string[] {
  if (data.actor.role === 'OWNER') return ['OWNER', 'ADMIN', 'EDITOR', 'CONTRIBUTOR', 'VIEWER']
  const project = data.projects.find(p => p.id === projectId)
  if (!project) return []
  const keys = new Set<string>()
  const direct = project.access.find(a => a.user.id === data.actor.id)
  if (direct) keys.add(direct.roleDef?.key ?? direct.role)
  const myTeamIds = new Set(
    (data.teams ?? [])
      .filter(t => t.members.some(m => m.userId === data.actor.id))
      .map(t => t.id),
  )
  for (const grant of project.teamAccess ?? []) {
    if (myTeamIds.has(grant.teamId)) keys.add(grant.roleDef.key)
  }
  return [...keys]
}

export function findWorkflowTransition(
  data: Workspace,
  task: Pick<Task, 'projectId' | 'statusId'>,
  toStatusId: string,
): WorkflowTransitionDef | undefined {
  const wf = getProjectWorkflow(data, task.projectId)
  if (!wf) return undefined
  return wf.transitions.find(
    tr => tr.fromStatusId === task.statusId && tr.toStatusId === toStatusId,
  )
}

export function getAllowedTargetStatuses(
  data: Workspace,
  task: Pick<Task, 'projectId' | 'statusId' | 'issueType'>,
): Status[] {
  const statuses = getProjectStatuses(data, task.projectId, task.issueType)
  const wf = getProjectWorkflow(data, task.projectId)
  if (!wf || !wf.enforceTransitions) return statuses

  const actorKeys = actorRoleKeysForProject(data, task.projectId)
  const isOwner = data.actor.role === 'OWNER'
  const allowedIds = new Set<string>([task.statusId])

  for (const tr of wf.transitions) {
    if (tr.fromStatusId !== task.statusId) continue
    if (!isOwner && tr.allowedRoleKeys.length > 0 && !tr.allowedRoleKeys.some(k => actorKeys.includes(k))) {
      continue
    }
    allowedIds.add(tr.toStatusId)
  }

  return statuses.filter(s => allowedIds.has(s.id))
}

export function transitionNeedsDialog(
  task: Pick<Task, 'assigneeId' | 'dueDate' | 'estimatedMinutes' | 'resolution'>,
  toStatus: Status,
  transition?: WorkflowTransitionDef,
): boolean {
  if (!transition) return false
  if (transition.requireAssignee && !task.assigneeId) return true
  if (transition.requireDueDate && !task.dueDate) return true
  if (transition.requireEstimate && (!task.estimatedMinutes || task.estimatedMinutes <= 0)) return true
  if (transition.requireResolution && toStatus.isComplete && !task.resolution) return true
  if (transition.promptComment) return true
  return false
}

export type ResolvedBoardColumn = {
  id: string
  name: string
  statuses: Status[]
  primaryStatusId: string
  wipLimit: number | null
}

export function resolveBoardColumns(
  data: Workspace,
  project?: Project | null,
): ResolvedBoardColumn[] {
  const statuses = getProjectStatuses(data, project?.id)
  if (project?.boardColumns?.length) {
    const byId = new Map(statuses.map(s => [s.id, s]))
    const cols: ResolvedBoardColumn[] = []
    for (const col of project.boardColumns) {
      const mapped = col.statusIds.map(id => byId.get(id)).filter((s): s is Status => Boolean(s))
      if (!mapped.length) continue
      cols.push({
        id: col.id,
        name: col.name,
        statuses: mapped,
        primaryStatusId: mapped[0]!.id,
        wipLimit: col.wipLimit,
      })
    }
    if (cols.length) return cols
  }
  return statuses.map(s => ({
    id: s.id,
    name: s.name,
    statuses: [s],
    primaryStatusId: s.id,
    wipLimit: null,
  }))
}
