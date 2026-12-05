import type { Project, ProjectPermission, Workspace, WorkspacePermission } from '../types/workspace'

export function hasWorkspacePermission(data: Workspace, permission: WorkspacePermission): boolean {
  if (data.actor.role === 'OWNER') return true
  return Boolean(data.workspacePermissions?.includes(permission))
}

export function hasProjectPermission(
  data: Workspace,
  project: Project | undefined,
  permission: ProjectPermission,
): boolean {
  if (data.actor.role === 'OWNER') return true
  if (!project) return false
  if (project.myPermissions) return project.myPermissions.includes(permission)
  return project.access.some(
    grant =>
      grant.user.id === data.actor.id &&
      (grant.roleDef
        ? grant.roleDef.permissions.includes(permission)
        : grant.role === 'EDITOR' &&
          permission !== 'MANAGE_PROJECT' &&
          permission !== 'MANAGE_MEMBERS'),
  )
}
