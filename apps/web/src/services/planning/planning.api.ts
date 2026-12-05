import type { Notification } from '../../types/notifications';
import type { DashboardData } from '../../types/tasks';
import { api, url } from '../http/client';

export const getDashboard = (projectId?: string, days = 14) =>
  api<DashboardData>(url('/dashboard', { projectId, days }).slice('/api/v1'.length))
export const getNotifications = () => api<{ items: Notification[]; unread: number }>('/notifications')
export const markNotificationsRead = (id?: string) => api('/notifications/read', 'PUT', { id })
export const addReminder = (taskId: string, fields: object) => api('/tasks/' + taskId + '/reminders', 'POST', fields)
export const removeReminder = (taskId: string, id: string) => api('/tasks/' + taskId + '/reminders/' + id, 'DELETE')
export const saveRecurrence = (taskId: string, fields: object) => api('/tasks/' + taskId + '/recurrence', 'PUT', fields)
export const removeRecurrence = (taskId: string) => api('/tasks/' + taskId + '/recurrence', 'DELETE')
