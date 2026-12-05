import { type Filters, type MyStats, type MyTasksResponse, type TaskDetails, type TaskPage, type TimesheetResponse, type WorklogEntry } from '../../types/tasks'
import { api, url } from '../http/client'

export const taskPageSize = 40

function queryTasks(request: Filters, offset: number, limit: number) {
  return api<TaskPage>(url('/tasks', { ...request, offset, limit }).slice('/api/v1'.length))
}

export async function fetchTasks(request: Filters, offset: number, view: 'table' | 'board' | 'calendar') {
  if (view === 'table') return queryTasks(request, offset, taskPageSize)
  const first = await queryTasks(request, 0, 100)
  for (let skip = 100; skip < first.total && skip < 1000; skip += 100) {
    const next = await queryTasks(request, skip, 100)
    if (!next.items.length) break
    first.items.push(...next.items)
  }
  return first
}

export const getMyTasks = (filters: Omit<Filters, 'offset' | 'limit' | 'scope' | 'sort'> = {}) =>
  api<MyTasksResponse>(url('/tasks/my', filters).slice('/api/v1'.length))
export const getMyStats = () => api<MyStats>('/tasks/my/stats')
export const getTags = () => api<{ items: string[] }>('/tasks/tags')
export const findTasks = (q: string) => queryTasks({ q }, 0, 50)
export const getTask = (id: string) => api<TaskDetails>('/tasks/' + id)
export const createTask = (fields: object) => api<{ id: string }>('/tasks', 'POST', fields)
export const createBugFromAlert = (fields: object) =>
  api<{ id?: string; taskId: string; issueKey: string; deduplicated?: boolean }>('/tasks/from-alert', 'POST', fields)
export const resolveMonitoringAlert = (taskId: string, alertId: string) =>
  api('/tasks/' + taskId + '/monitoring/' + alertId + '/resolve', 'POST', {})
export const updateTask = (id: string, fields: object) => api('/tasks/' + id, 'PATCH', fields)
export const deleteDraft = (id: string) => api('/tasks/' + id, 'DELETE')
export const updateTasks = (ids: string[], fields: object) => api('/tasks/bulk', 'POST', { ...fields, ids })
export const archiveTask = (id: string, archived: boolean) => api('/tasks/' + id + '/archive', 'PUT', { archived })
export const setTaskDependency = (id: string, blocker: string, linked: boolean) =>
  api('/tasks/' + id + '/dependencies/' + blocker, linked ? 'PUT' : 'DELETE')
export const setTaskWatch = (id: string, watching: boolean) => api('/tasks/' + id + '/watch', 'PUT', { watching })
export const addWorklog = (taskId: string, fields: { minutes: number; loggedOn?: string; note?: string }) =>
  api<WorklogEntry>('/tasks/' + taskId + '/worklogs', 'POST', fields)
export const removeWorklog = (taskId: string, worklogId: string) =>
  api('/tasks/' + taskId + '/worklogs/' + worklogId, 'DELETE')
export const getTimesheet = (params: { startDate?: string; endDate?: string; projectId?: string; userId?: string }) =>
  api<TimesheetResponse>(url('/timesheet', params).slice('/api/v1'.length))
