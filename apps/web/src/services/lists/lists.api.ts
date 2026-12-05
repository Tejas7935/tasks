import { type BoardColumnDef, type Release, type Sprint } from '../../types/workspace'
import { api } from '../http/client'

export const createProject = (fields: object) => api<{ id: string }>('/projects', 'POST', fields)
export const updateProject = (id: string, fields: object) => api('/projects/' + id, 'PATCH', fields)
export const setProjectWorkflow = (projectId: string, workflowId: string | null) =>
  api('/projects/' + projectId + '/workflow', 'PUT', { workflowId })
export const setBoardColumns = (
  projectId: string,
  columns: { name: string; statusIds: string[]; wipLimit?: number | null }[],
) => api<BoardColumnDef[]>('/projects/' + projectId + '/board-columns', 'PUT', { columns })
export const setProjectAccess = (
  projectId: string,
  userId: string,
  payload: string | null | { role?: 'VIEWER' | 'EDITOR' | null; roleId?: string | null },
) =>
  api(
    '/projects/' + projectId + '/access/' + userId,
    'PUT',
    typeof payload === 'object' && payload !== null ? payload : { role: payload },
  )
export const setProjectTeamAccess = (projectId: string, teamId: string, roleId: string | null) =>
  api('/projects/' + projectId + '/team-access/' + teamId, 'PUT', { roleId })
export const moveProjectIssue = (projectId: string, taskId: string, anchorId: string, direction: 'before' | 'after') =>
  api('/projects/' + projectId + '/task-order', 'PUT', { taskId, anchorId, direction })

export const getProjectSprints = (projectId: string) => api<Sprint[]>('/projects/' + projectId + '/sprints')
export const createSprint = (projectId: string, fields: object) => api<Sprint>('/projects/' + projectId + '/sprints', 'POST', fields)
export const updateSprint = (projectId: string, sprintId: string, fields: object) =>
  api<Sprint>('/projects/' + projectId + '/sprints/' + sprintId, 'PATCH', fields)
export const completeSprint = (projectId: string, sprintId: string, targetSprintId?: string | null) =>
  api<Sprint>('/projects/' + projectId + '/sprints/' + sprintId + '/complete', 'POST', { targetSprintId })
export const deleteSprint = (projectId: string, sprintId: string) =>
  api('/projects/' + projectId + '/sprints/' + sprintId, 'DELETE')

export const getProjectReleases = (projectId: string) => api<Release[]>('/projects/' + projectId + '/releases')
export const createRelease = (projectId: string, fields: object) => api<Release>('/projects/' + projectId + '/releases', 'POST', fields)
export const updateRelease = (projectId: string, releaseId: string, fields: object) =>
  api<Release>('/projects/' + projectId + '/releases/' + releaseId, 'PATCH', fields)
export const deleteRelease = (projectId: string, releaseId: string) =>
  api('/projects/' + projectId + '/releases/' + releaseId, 'DELETE')
