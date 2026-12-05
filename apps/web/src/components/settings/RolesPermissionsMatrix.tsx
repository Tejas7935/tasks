import { Pencil, Plus, Shield, ShieldCheck, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useAction } from '../../hooks/useAction'
import {
  createProjectRole,
  deleteProjectRole,
  updateProjectRole,
  updateWorkspacePermissions,
} from '../../services/workspace/workspace.api'
import type {
  ProjectPermission,
  ProjectRoleDef,
  Workspace,
  WorkspacePermission,
} from '../../types/workspace'
import { Dialog } from '../common/Dialog'
import { ConfirmDialog } from '../common/ConfirmDialog'
import { ColorSwatchPicker, LIST_COLORS } from '../lists/ColorSwatchPicker'

const WORKSPACE_PERMISSION_ROWS: {
  key: WorkspacePermission
  label: string
  hint: string
}[] = [
  {
    key: 'MANAGE_WORKSPACE',
    label: 'Manage Workspace & Workflow',
    hint: 'Manage branding/URL, workflows, transitions, automations, templates, imports, and project roles',
  },
  {
    key: 'MANAGE_MEMBERS_TEAMS',
    label: 'Manage Members & Teams',
    hint: 'Invite users, add workspace members, and create or organize Teams',
  },
  {
    key: 'VIEW_DASHBOARD',
    label: 'View Analytics Dashboard',
    hint: 'Access cross-project KPI charts, trends, and overdue workload analytics',
  },
  {
    key: 'CREATE_PROJECTS',
    label: 'Create Projects',
    hint: 'Create new projects across the workspace',
  },
]

const PROJECT_PERMISSION_ROWS: {
  key: ProjectPermission
  label: string
  hint: string
}[] = [
  { key: 'BROWSE_PROJECT', label: 'Browse Project', hint: 'View project board, list, backlog, and issues' },
  { key: 'CREATE_ISSUES', label: 'Create Issues', hint: 'Create Epics, Stories, Tasks, Bugs, and Subtasks' },
  { key: 'EDIT_ISSUES', label: 'Edit Issues & Backlog', hint: 'Edit descriptions, assignees, dates, reorder & archive' },
  { key: 'TRANSITION_ISSUES', label: 'Transition Statuses', hint: 'Move issues across workflow columns and change status' },
  { key: 'MANAGE_SPRINTS_RELEASES', label: 'Manage Sprints & Releases', hint: 'Create, start, complete sprints and publish releases' },
  { key: 'MANAGE_MEMBERS', label: 'Manage Members & Teams', hint: 'Assign project roles to members and workspace teams' },
  { key: 'MANAGE_PROJECT', label: 'Manage Project Settings', hint: 'Edit project name, key, color, and archive/restore' },
]

export function RolesPermissionsMatrix({ data }: { data: Workspace }) {
  const action = useAction()
  const [roleDialog, setRoleDialog] = useState<ProjectRoleDef | 'new' | null>(null)
  const [roleName, setRoleName] = useState('')
  const [roleDescription, setRoleDescription] = useState('')
  const [roleColor, setRoleColor] = useState<string>(LIST_COLORS[0]!)
  const [rolePerms, setRolePerms] = useState<ProjectPermission[]>(['BROWSE_PROJECT', 'CREATE_ISSUES'])
  const [deletingRole, setDeletingRole] = useState<ProjectRoleDef | null>(null)

  function openCreateRole() {
    setRoleDialog('new')
    setRoleName('')
    setRoleDescription('')
    setRoleColor(LIST_COLORS[0]!)
    setRolePerms(['BROWSE_PROJECT', 'CREATE_ISSUES'])
  }

  function openEditRole(role: ProjectRoleDef) {
    setRoleDialog(role)
    setRoleName(role.name)
    setRoleDescription(role.description)
    setRoleColor(role.color)
    setRolePerms(role.permissions)
  }

  const isOwner = data.actor.role === 'OWNER'
  const canManageWorkspace =
    isOwner || Boolean(data.workspacePermissions?.includes('MANAGE_WORKSPACE'))
  const adminPerms = new Set<WorkspacePermission>(
    data.workspace.adminPermissions ?? ['MANAGE_MEMBERS_TEAMS', 'VIEW_DASHBOARD', 'CREATE_PROJECTS'],
  )
  const memberPerms = new Set<WorkspacePermission>(
    data.workspace.memberPermissions ?? ['CREATE_PROJECTS'],
  )
  const projectRoles = data.projectRoles ?? []

  async function toggleWorkspacePerm(target: 'ADMIN' | 'MEMBER', perm: WorkspacePermission) {
    if (!isOwner) return
    const current = new Set(target === 'ADMIN' ? adminPerms : memberPerms)
    if (current.has(perm)) current.delete(perm)
    else current.add(perm)
    await action.run(
      () =>
        updateWorkspacePermissions(
          target === 'ADMIN'
            ? { adminPermissions: [...current] }
            : { memberPermissions: [...current] },
        ),
      'Workspace permission matrix updated.',
    )
  }

  async function toggleProjectPerm(role: ProjectRoleDef, perm: ProjectPermission) {
    if (!canManageWorkspace) return
    if (perm === 'BROWSE_PROJECT') return
    if (role.key === 'ADMIN' && (perm === 'MANAGE_PROJECT' || perm === 'MANAGE_MEMBERS')) return
    const next = new Set(role.permissions)
    if (next.has(perm)) next.delete(perm)
    else next.add(perm)
    await action.run(
      () => updateProjectRole(role.id, { permissions: [...next] }),
      `Updated permissions for ${role.name}.`,
    )
  }

  async function submitRoleForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!roleName.trim() || !roleDialog) return
    const permissions = rolePerms.length ? rolePerms : (['BROWSE_PROJECT'] as ProjectPermission[])
    if (roleDialog === 'new') {
      const created = await action.run(
        () =>
          createProjectRole({
            name: roleName.trim(),
            description: roleDescription.trim(),
            color: roleColor,
            permissions,
          }),
        'Custom project role created.',
      )
      if (created) setRoleDialog(null)
    } else {
      const updated = await action.run(
        () =>
          updateProjectRole(roleDialog.id, {
            name: roleName.trim(),
            description: roleDescription.trim(),
            color: roleColor,
            permissions,
          }),
        'Project role updated.',
      )
      if (updated) setRoleDialog(null)
    }
  }

  return (
    <section className="card panel stack" style={{ gridColumn: '1 / -1' }}>
      <div className="row">
        <div className="section-title">
          <ShieldCheck size={18} />
          <h2>Roles &amp; Permission Matrix</h2>
        </div>
        {canManageWorkspace && (
          <button type="button" className="primary" onClick={openCreateRole}>
            <Plus size={15} /> New project role
          </button>
        )}
      </div>

      <p className="muted">
        Configure what each Workspace Role can administer and customize granular permissions for built-in and custom Project Roles.
      </p>

      {/* Workspace Permission Matrix */}
      <div className="stack" style={{ gap: 8 }}>
        <div className="row">
          <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Shield size={15} /> Workspace Permissions
          </h3>
          {!isOwner && (
            <span className="pill">Only Workspace Owners can edit workspace role grants</span>
          )}
        </div>
        <div className="matrix-scroll">
          <table className="perm-matrix">
            <thead>
              <tr>
                <th>Capability</th>
                <th style={{ textAlign: 'center', width: 110 }}>Owner</th>
                <th style={{ textAlign: 'center', width: 110 }}>Admin</th>
                <th style={{ textAlign: 'center', width: 110 }}>Member</th>
              </tr>
            </thead>
            <tbody>
              {WORKSPACE_PERMISSION_ROWS.map(row => (
                <tr key={row.key}>
                  <td>
                    <div style={{ fontWeight: 600, fontSize: 13 }}>{row.label}</div>
                    <small style={{ color: 'var(--ink-3)' }}>{row.hint}</small>
                  </td>
                  <td style={{ textAlign: 'center' }}>
                    <input type="checkbox" checked disabled aria-label={`Owner ${row.label}`} />
                  </td>
                  <td style={{ textAlign: 'center' }}>
                    <input
                      type="checkbox"
                      checked={adminPerms.has(row.key)}
                      disabled={!isOwner || action.pending}
                      aria-label={`Admin ${row.label}`}
                      onChange={() => void toggleWorkspacePerm('ADMIN', row.key)}
                    />
                  </td>
                  <td style={{ textAlign: 'center' }}>
                    <input
                      type="checkbox"
                      checked={memberPerms.has(row.key)}
                      disabled={!isOwner || action.pending}
                      aria-label={`Member ${row.label}`}
                      onChange={() => void toggleWorkspacePerm('MEMBER', row.key)}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Project Role Permission Matrix */}
      {projectRoles.length > 0 && (
        <div className="stack separated" style={{ gap: 8 }}>
          <h3 style={{ margin: 0 }}>Project Role Permissions</h3>
          <div className="matrix-scroll">
            <table className="perm-matrix">
              <thead>
                <tr>
                  <th>Project Permission</th>
                  {projectRoles.map(role => (
                    <th key={role.id} style={{ textAlign: 'center', minWidth: 125 }}>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <span className="dot" style={{ background: role.color }} />
                        <span>{role.name}</span>
                        {!role.isSystem && canManageWorkspace && (
                          <>
                            <button
                              type="button"
                              className="icon ghost"
                              style={{ width: 22, minWidth: 22, height: 22, minHeight: 22 }}
                              title={`Edit ${role.name}`}
                              aria-label={`Edit ${role.name}`}
                              onClick={() => openEditRole(role)}
                            >
                              <Pencil size={12} />
                            </button>
                            <button
                              type="button"
                              className="icon ghost"
                              style={{ width: 22, minWidth: 22, height: 22, minHeight: 22 }}
                              title={`Delete ${role.name}`}
                              aria-label={`Delete ${role.name}`}
                              onClick={() => setDeletingRole(role)}
                            >
                              <Trash2 size={12} />
                            </button>
                          </>
                        )}
                      </div>
                      {role.isSystem && (
                        <div style={{ fontSize: 10, fontWeight: 500, color: 'var(--ink-3)' }}>System</div>
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {PROJECT_PERMISSION_ROWS.map(row => (
                  <tr key={row.key}>
                    <td>
                      <div style={{ fontWeight: 600, fontSize: 13 }}>{row.label}</div>
                      <small style={{ color: 'var(--ink-3)' }}>{row.hint}</small>
                    </td>
                    {projectRoles.map(role => {
                      const locked =
                        !canManageWorkspace ||
                        row.key === 'BROWSE_PROJECT' ||
                        (role.key === 'ADMIN' &&
                          (row.key === 'MANAGE_PROJECT' || row.key === 'MANAGE_MEMBERS'))
                      return (
                        <td key={role.id} style={{ textAlign: 'center' }}>
                          <input
                            type="checkbox"
                            checked={role.permissions.includes(row.key)}
                            disabled={locked || action.pending}
                            aria-label={`${role.name} ${row.label}`}
                            onChange={() => void toggleProjectPerm(role, row.key)}
                          />
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {roleDialog && (
        <Dialog
          title={roleDialog === 'new' ? 'Create custom project role' : `Edit role · ${roleDialog.name}`}
          close={() => setRoleDialog(null)}
        >
          <form className="stack" onSubmit={submitRoleForm}>
            <label>
              Role name *
              <input
                required
                autoFocus
                maxLength={80}
                placeholder="e.g. Product Manager, External Reviewer"
                value={roleName}
                onChange={e => setRoleName(e.target.value)}
              />
            </label>
            <label>
              Description
              <input
                maxLength={300}
                placeholder="What members with this role can do in a project"
                value={roleDescription}
                onChange={e => setRoleDescription(e.target.value)}
              />
            </label>
            <ColorSwatchPicker value={roleColor} onChange={setRoleColor} />
            <div className="stack" style={{ gap: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-2)' }}>Permissions</span>
              {PROJECT_PERMISSION_ROWS.map(row => {
                const checked = rolePerms.includes(row.key)
                return (
                  <label className="check" key={row.key}>
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={row.key === 'BROWSE_PROJECT'}
                      onChange={() => {
                        setRolePerms(prev =>
                          prev.includes(row.key)
                            ? prev.filter(p => p !== row.key)
                            : [...prev, row.key],
                        )
                      }}
                    />
                    <span>
                      <strong>{row.label}</strong>
                      <small style={{ display: 'block', color: 'var(--ink-3)' }}>{row.hint}</small>
                    </span>
                  </label>
                )
              })}
            </div>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" onClick={() => setRoleDialog(null)}>Cancel</button>
              <button type="submit" className="primary" disabled={action.pending || !roleName.trim()}>
                {roleDialog === 'new' ? 'Create role' : 'Save changes'}
              </button>
            </div>
          </form>
        </Dialog>
      )}

      {deletingRole && (
        <ConfirmDialog
          title={`Delete “${deletingRole.name}”?`}
          message="Any project members or teams currently using this custom role will be switched to Viewer."
          confirmLabel="Delete role"
          danger
          pending={action.pending}
          onCancel={() => setDeletingRole(null)}
          onConfirm={() => {
            void action
              .run(() => deleteProjectRole(deletingRole.id), 'Custom project role deleted.')
              .then(() => setDeletingRole(null))
          }}
        />
      )}
    </section>
  )
}
