import type { ActivityEntry, Comment, Page } from '../../types/discussion'
import { api } from '../http/client'

export const listComments = (taskId: string, offset: number) => api<Page<Comment>>('/tasks/' + taskId + '/comments?offset=' + offset)
export const listActivity = (taskId: string, offset: number) => api<Page<ActivityEntry>>('/tasks/' + taskId + '/activity?offset=' + offset)
export function saveComment(taskId: string, commentId: string, body: string, mentions: string[]) {
  const path = '/tasks/' + taskId + '/comments'
  return api<{ id?: string }>(commentId ? path + '/' + commentId : path, commentId ? 'PATCH' : 'POST', { body, mentions })
}
export const deleteComment = (taskId: string, id: string) => api('/tasks/' + taskId + '/comments/' + id, 'DELETE')
