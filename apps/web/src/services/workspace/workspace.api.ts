import type { Filters } from '../../types/tasks'
import type {
  Person,
  ProjectPermission,
  ProjectRoleDef,
  TeamSummary,
  Workspace,
  WorkspacePermission,
} from '../../types/workspace'
import { api } from '../http/client'

export type PendingInvitation = { email: string; expiresAt: string }

export const getWorkspace = () => api<Workspace>('/workspace')
export const updateProfile = (fields: object) => api('/profile', 'PATCH', fields)
export const uploadAvatar = (file: File) => {
  const form = new FormData()
  form.append('file', file)
  return api<Person>('/profile/avatar', 'POST', form)
}
export const removeAvatar = () => api<Person>('/profile/avatar', 'DELETE')
export const createInvitation = (email: FormDataEntryValue | null) => api<{ path: string }>('/invitations', 'POST', { email })
export const getInvitations = () => api<PendingInvitation[]>('/invitations')
export const revokeInvitation = (email: string) => api('/invitations/revoke', 'POST', { email })
export const addMember = (fields: { name: string; email: string; password: string; timezone?: string }) =>
  api('/members', 'POST', fields)
export const updateMemberRole = (userId: string, role: 'ADMIN' | 'MEMBER') =>
  api<Person>('/members/' + userId + '/role', 'PATCH', { role })
export const updateWorkspacePermissions = (fields: {
  adminPermissions?: WorkspacePermission[]
  memberPermissions?: WorkspacePermission[]
}) => api('/workspace/permissions', 'PATCH', fields)
export const updateWorkspaceBranding = (fields: {
  name?: string
  slug?: string
  publicUrl?: string | null
  brandColor?: string
}) =>
  api<{
    id: string
    name: string
    slug: string | null
    publicUrl: string | null
    brandColor: string
    logoUrl: string | null
  }>('/workspace/branding', 'PATCH', fields)
export const uploadWorkspaceLogo = (file: File) => {
  const form = new FormData()
  form.append('file', file)
  return api<{ id: string; logoUrl: string | null }>('/workspace/logo', 'POST', form)
}
export const removeWorkspaceLogo = () =>
  api<{ id: string; logoUrl: string | null }>('/workspace/logo', 'DELETE')

export const createProjectRole = (fields: {
  name: string
  description?: string
  color?: string
  permissions: ProjectPermission[]
}) => api<ProjectRoleDef>('/project-roles', 'POST', fields)
export const updateProjectRole = (
  id: string,
  fields: {
    name?: string
    description?: string | null
    color?: string
    permissions?: ProjectPermission[]
  },
) => api<ProjectRoleDef>('/project-roles/' + id, 'PATCH', fields)
export const deleteProjectRole = (id: string) => api('/project-roles/' + id, 'DELETE')

export const createTeam = (fields: {
  name: string
  key?: string
  description?: string
  color?: string
  leadId?: string | null
  memberIds?: string[]
}) => api<TeamSummary>('/teams', 'POST', fields)
export const updateTeam = (
  id: string,
  fields: {
    name?: string
    key?: string
    description?: string | null
    color?: string
    leadId?: string | null
    archived?: boolean
  },
) => api<TeamSummary>('/teams/' + id, 'PATCH', fields)
export const setTeamMembers = (id: string, userIds: string[]) =>
  api<TeamSummary>('/teams/' + id + '/members', 'PUT', { userIds })
export const deleteTeam = (id: string) => api('/teams/' + id, 'DELETE')

export const saveFilter = (name: string, filters: Filters) => api('/filters', 'POST', { name, filters })
export const deleteFilter = (id: string) => api('/filters/' + id, 'DELETE')
