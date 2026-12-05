import { Copy, Plus, UserPlus, Users, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useAction } from '../../hooks/useAction'
import { setProjectAccess, setProjectTeamAccess } from '../../services/lists/lists.api'
import { addMember, createInvitation } from '../../services/workspace/workspace.api'
import { type Project, type Workspace } from '../../types/workspace'
import { Dialog } from '../common/Dialog'
import { Feedback } from '../common/Feedback'
import { SelectField } from '../ui/SelectField'
import { inviteShareUrl } from '../../utils/url'
import { MemberRolePicker } from './MemberRolePicker'

export function ListMembersDialog({
  data,
  project,
  close,
}: {
  data: Workspace
  project: Project
  close: () => void
}) {
  const action = useAction()
  const [inviteMode, setInviteMode] = useState<'none' | 'link' | 'direct'>('none')
  const [inviteLink, setInviteLink] = useState('')
  const [addTeamId, setAddTeamId] = useState('')

  const isOwner = data.actor.role === 'OWNER'
  const canManageWorkspaceMembers =
    isOwner || Boolean(data.workspacePermissions?.includes('MANAGE_MEMBERS_TEAMS'))
  const canManage =
    isOwner ||
    Boolean(project.myPermissions?.includes('MANAGE_MEMBERS')) ||
    project.access.some(grant => grant.user.id === data.actor.id && grant.role === 'EDITOR')

  const projectRoles = data.projectRoles ?? []
  const roleOptions = projectRoles.map(r => ({ value: r.id, label: r.name, color: r.color }))
  const defaultRoleId =
    projectRoles.find(r => r.key === 'EDITOR')?.id ?? projectRoles[0]?.id ?? ''

  const allTeams = data.teams ?? []
  const assignedTeamAccess = project.teamAccess ?? []
  const assignedTeamIds = new Set(assignedTeamAccess.map(ta => ta.teamId))
  const availableTeams = allTeams.filter(t => !t.archivedAt && !assignedTeamIds.has(t.id))

  function accessPayload(roleIdOrLegacy: string) {
    if (projectRoles.some(r => r.id === roleIdOrLegacy)) {
      return { roleId: roleIdOrLegacy }
    }
    return { role: roleIdOrLegacy as 'VIEWER' | 'EDITOR' }
  }

  async function inviteByEmail(email: string) {
    const result = await action.run(() => createInvitation(email), 'Invite link created.')
    if (result) {
      const link = inviteShareUrl(data.workspace, result.path)
      setInviteLink(link)
      setInviteMode('link')
      void navigator.clipboard?.writeText(link).catch(() => {})
    }
  }

  async function createTeammate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    const created = await action.run(
      () =>
        addMember({
          name: String(fields.get('name')),
          email: String(fields.get('email')),
          password: String(fields.get('password')),
          timezone: data.actor.timezone,
        }) as Promise<{ id: string }>,
      'Teammate added to workspace.',
    )
    if (created?.id) {
      await action.run(
        () => setProjectAccess(project.id, created.id, defaultRoleId ? { roleId: defaultRoleId } : 'EDITOR'),
        'Added teammate to project.',
      )
      form.reset()
      setInviteMode('none')
    }
  }

  return (
    <Dialog title={`Access · ${project.name}`} close={close}>
      <div className="stack">
        <div className="actions">
          <span className="nav-code" style={{ background: project.color }}>{project.key}</span>
          <span className="muted">
            Assign individual members or entire Teams using Project Roles from your workspace permission matrix.
          </span>
        </div>

        {/* Teams Access Section */}
        {(assignedTeamAccess.length > 0 || (canManage && availableTeams.length > 0)) && (
          <div className="stack" style={{ gap: 8 }}>
            <div className="actions" style={{ gap: 6 }}>
              <Users size={14} style={{ color: 'var(--ink-2)' }} />
              <strong style={{ fontSize: 12.5 }}>Teams</strong>
            </div>

            {assignedTeamAccess.map(grant => (
              <div className="member-row" key={grant.teamId}>
                <span className="nav-code" style={{ background: grant.team.color }}>
                  {grant.team.key}
                </span>
                <div className="grow" style={{ minWidth: 0 }}>
                  <strong style={{ fontSize: 12.5 }}>{grant.team.name}</strong>
                  <small>Team access</small>
                </div>
                {canManage && roleOptions.length > 0 ? (
                  <div className="actions nowrap" style={{ gap: 6 }}>
                    <SelectField
                      ariaLabel={`Project role for team ${grant.team.name}`}
                      value={grant.roleId}
                      variant="inline"
                      align="end"
                      options={roleOptions}
                      onChange={roleId =>
                        void action.run(
                          () => setProjectTeamAccess(project.id, grant.teamId, roleId),
                          `Updated role for ${grant.team.name}.`,
                        )
                      }
                    />
                    <button
                      type="button"
                      className="icon ghost"
                      style={{ width: 26, minWidth: 26, height: 26, minHeight: 26 }}
                      aria-label={`Remove team ${grant.team.name}`}
                      onClick={() =>
                        void action.run(
                          () => setProjectTeamAccess(project.id, grant.teamId, null),
                          `Removed ${grant.team.name} from project.`,
                        )
                      }
                    >
                      <X size={14} />
                    </button>
                  </div>
                ) : (
                  <span className="pill">{grant.roleDef.name}</span>
                )}
              </div>
            ))}

            {canManage && availableTeams.length > 0 && defaultRoleId && (
              <div className="row" style={{ gap: 8 }}>
                <div className="grow">
                  <SelectField
                    ariaLabel="Select a team to add"
                    placeholder="Add a workspace team…"
                    value={addTeamId}
                    options={availableTeams.map(t => ({
                      value: t.id,
                      label: `${t.name} (${t.key})`,
                      color: t.color,
                    }))}
                    onChange={setAddTeamId}
                  />
                </div>
                <button
                  type="button"
                  disabled={!addTeamId || action.pending}
                  onClick={() => {
                    const team = availableTeams.find(t => t.id === addTeamId)
                    if (!team) return
                    void action
                      .run(
                        () => setProjectTeamAccess(project.id, team.id, defaultRoleId),
                        `Granted ${team.name} access to ${project.name}.`,
                      )
                      .then(ok => {
                        if (ok) setAddTeamId('')
                      })
                  }}
                >
                  <Plus size={14} /> Add team
                </button>
              </div>
            )}
          </div>
        )}

        {/* Direct Members */}
        <div className="stack" style={{ gap: 8 }}>
          <strong style={{ fontSize: 12.5 }}>Members</strong>
          <MemberRolePicker
            members={project.access}
            allUsers={data.users}
            projectRoles={projectRoles}
            currentUserId={data.actor.id}
            canEdit={canManage}
            onAdd={(user, roleIdOrLegacy) =>
              void action.run(
                () => setProjectAccess(project.id, user.id, accessPayload(roleIdOrLegacy)),
                `${user.name} added to project.`,
              )
            }
            onRoleChange={(userId, roleIdOrLegacy) =>
              void action.run(
                () => setProjectAccess(project.id, userId, accessPayload(roleIdOrLegacy)),
                'Project role updated.',
              )
            }
            onRemove={userId =>
              void action.run(() => setProjectAccess(project.id, userId, null), 'Member removed from project.')
            }
            onInviteEmail={canManageWorkspaceMembers ? inviteByEmail : undefined}
          />
        </div>

        {canManageWorkspaceMembers && (
          <div className="stack separated" style={{ gap: 10 }}>
            <div className="row">
              <span className="muted">Need to onboard someone new to the workspace?</span>
              <div className="actions">
                <button
                  type="button"
                  className={inviteMode === 'direct' ? 'secondary' : 'ghost'}
                  onClick={() => setInviteMode(prev => (prev === 'direct' ? 'none' : 'direct'))}
                >
                  <UserPlus size={14} /> Add teammate
                </button>
                <button
                  type="button"
                  className={inviteMode === 'link' ? 'secondary' : 'ghost'}
                  onClick={() => setInviteMode(prev => (prev === 'link' ? 'none' : 'link'))}
                >
                  Invite link
                </button>
              </div>
            </div>

            {inviteMode === 'direct' && (
              <form className="stack item" onSubmit={createTeammate}>
                <div className="form-grid">
                  <label>Name<input name="name" required placeholder="Alex Rivera" /></label>
                  <label>Email<input name="email" type="email" required placeholder="alex@company.com" /></label>
                </div>
                <label>
                  Initial password (min 10 chars)
                  <input name="password" type="password" minLength={10} required placeholder="••••••••••" />
                </label>
                <div className="actions">
                  <button type="submit" className="primary" disabled={action.pending}>
                    Create &amp; add to project
                  </button>
                </div>
              </form>
            )}

            {inviteMode === 'link' && (
              <div className="stack item">
                <form
                  className="row"
                  onSubmit={event => {
                    event.preventDefault()
                    const email = String(new FormData(event.currentTarget).get('email') ?? '').trim()
                    if (email) void inviteByEmail(email)
                  }}
                >
                  <input name="email" type="email" required placeholder="teammate@company.com" className="grow" />
                  <button type="submit" disabled={action.pending}>Create link</button>
                </form>
                {inviteLink && (
                  <div className="row">
                    <input value={inviteLink} readOnly onFocus={event => event.target.select()} className="grow" />
                    <button
                      type="button"
                      onClick={() =>
                        void action.run(async () => {
                          await navigator.clipboard.writeText(inviteLink)
                          return true
                        }, 'Copied.')
                      }
                    >
                      <Copy size={14} /> Copy
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        <Feedback value={action.feedback} />
      </div>
    </Dialog>
  )
}
