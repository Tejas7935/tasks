import type {
  AutomationRuleDef,
  MonitoringIntegrationDef,
  MonitoringProvider,
  WorkflowDef,
  WorkflowTransitionDef,
} from '../../types/workspace'
import { api } from '../http/client'

const statuses = '/workflow/statuses'
export const getStatusImpact = (id: string) => api<{ affected: number }>(statuses + '/' + id + '/impact')
export const saveStatus = (id: string | undefined, fields: object) => api(id ? statuses + '/' + id : statuses, id ? 'PATCH' : 'POST', fields)
export const reorderStatuses = (ids: string[], workflowId?: string) => api('/workflow/order', 'PUT', { ids, workflowId })
export const setDefaultStatus = (statusId: string, workflowId?: string) => api('/workflow/default', 'PUT', { statusId, workflowId })

export const createWorkflow = (fields: {
  name: string;
  description?: string;
  preset?: 'SOFTWARE' | 'MARKETING' | 'OPERATIONS' | 'CLONE';
  sourceWorkflowId?: string;
  enforceTransitions?: boolean;
}) => api<WorkflowDef>('/workflows', 'POST', fields)
export const updateWorkflow = (id: string, fields: {
  name?: string;
  description?: string;
  enforceTransitions?: boolean;
  defaultStatusId?: string;
}) => api<WorkflowDef>('/workflows/' + id, 'PATCH', fields)
export const deleteWorkflow = (id: string) => api('/workflows/' + id, 'DELETE')

export const createTransition = (workflowId: string, fields: Omit<WorkflowTransitionDef, 'id' | 'workflowId' | 'position'>) =>
  api<WorkflowTransitionDef>('/workflows/' + workflowId + '/transitions', 'POST', fields)
export const updateTransition = (id: string, fields: Partial<Omit<WorkflowTransitionDef, 'id' | 'workflowId' | 'position'>>) =>
  api<WorkflowTransitionDef>('/workflows/transitions/' + id, 'PATCH', fields)
export const deleteTransition = (id: string) => api('/workflows/transitions/' + id, 'DELETE')

export const createAutomation = (fields: {
  name: string;
  projectId?: string | null;
  enabled?: boolean;
  triggerType: AutomationRuleDef['triggerType'];
  triggerStatusId?: string | null;
  actionType: AutomationRuleDef['actionType'];
  actionConfig?: AutomationRuleDef['actionConfig'];
}) => api<AutomationRuleDef>('/automations', 'POST', fields)
export const updateAutomation = (id: string, fields: Partial<Omit<AutomationRuleDef, 'id' | 'workspaceId' | 'createdAt'>>) =>
  api<AutomationRuleDef>('/automations/' + id, 'PATCH', fields)
export const deleteAutomation = (id: string) => api('/automations/' + id, 'DELETE')

export const createMonitoringIntegration = (fields: {
  provider: MonitoringProvider;
  name: string;
  projectId: string;
  enabled?: boolean;
  apiToken?: string | null;
  externalBaseUrl?: string | null;
  externalOrgSlug?: string | null;
  externalProjectSlug?: string | null;
  autoCreateBugs?: boolean;
  autoResolveSync?: boolean;
  defaultAssigneeId?: string | null;
}) => api<MonitoringIntegrationDef>('/integrations/monitoring', 'POST', fields)

export const updateMonitoringIntegration = (
  id: string,
  fields: Partial<{
    name: string;
    projectId: string;
    enabled: boolean;
    apiToken: string | null;
    externalBaseUrl: string | null;
    externalOrgSlug: string | null;
    externalProjectSlug: string | null;
    autoCreateBugs: boolean;
    autoResolveSync: boolean;
    defaultAssigneeId: string | null;
    rotateSecret: boolean;
  }>,
) => api<MonitoringIntegrationDef>('/integrations/monitoring/' + id, 'PATCH', fields)

export const deleteMonitoringIntegration = (id: string) =>
  api('/integrations/monitoring/' + id, 'DELETE')

export const testMonitoringIntegration = (id: string) =>
  api<{ status: string; taskId?: string; issueKey?: string }>('/integrations/monitoring/' + id + '/test', 'POST', {})

export const listSentryProjects = (id: string) =>
  api<{ orgSlug: string | null; projects: { slug: string; name: string; org: string }[] }>(
    '/integrations/monitoring/' + id + '/sentry-projects',
  )

export const syncSentryIntegration = (
  id: string,
  options?: {
    query?: string;
    timeWindow?: 'all' | '24h' | '7d' | '14d' | '30d';
    limit?: number;
    projectSlugs?: string[];
  },
) =>
  api<{
    synced: number;
    created: number;
    updated: number;
    scannedProjects: string[];
    createdKeys: string[];
  }>('/integrations/monitoring/' + id + '/sync', 'POST', options ?? {})
