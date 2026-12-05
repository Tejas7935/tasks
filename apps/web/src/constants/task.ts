import type { IssueType, Priority } from '../types/tasks';
import type { Status } from '../types/workspace';

export const priorities: Priority[] = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']
export const issueTypes: IssueType[] = ['EPIC', 'STORY', 'TASK', 'BUG', 'SUBTASK']
export const topLevelIssueTypes: IssueType[] = ['EPIC', 'STORY', 'TASK', 'BUG']

export const issueTypeLabels: Record<IssueType, string> = {
  EPIC: 'Epic',
  STORY: 'Story',
  TASK: 'Task',
  BUG: 'Bug',
  SUBTASK: 'Subtask',
}

export const issueTypeColors: Record<IssueType, string> = {
  EPIC: '#7c3aed',
  STORY: '#16a34a',
  TASK: '#3361ff',
  BUG: '#df2409',
  SUBTASK: '#64748b',
}

export function allowedStatusesFor(statuses: Status[], issueType: IssueType) {
  const matching = statuses.filter(status => !status.allowedTypes?.length || status.allowedTypes.includes(issueType));
  return matching.length ? matching : statuses;
}
