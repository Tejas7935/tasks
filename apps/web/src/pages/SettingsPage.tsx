import { useQuery } from '@tanstack/react-query'
import { Activity, Copy, GitBranch, Globe, ShieldCheck, Trash2, UserCircle, UserPlus, Zap } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Avatar } from '../components/common/Avatar'
import { Feedback } from '../components/common/Feedback'
import { AutomationRulesCard } from '../components/settings/AutomationRulesCard'
import { IntegrationsCard } from '../components/settings/IntegrationsCard'
import { RolesPermissionsMatrix } from '../components/settings/RolesPermissionsMatrix'
import { WorkflowManagerCard } from '../components/settings/WorkflowManagerCard'
import { WorkspaceBrandingCard } from '../components/settings/WorkspaceBrandingCard'
import { SelectField } from '../components/ui/SelectField'
import { useAction } from '../hooks/useAction'
import {
  addMember,
  createInvitation,
  getInvitations,
  revokeInvitation,
  updateMemberRole,
} from '../services/workspace/workspace.api'
import { type Workspace } from '../types/workspace'
import { inviteShareUrl } from '../utils/url'

type SettingsTab = 'branding' | 'workflows' | 'automations' | 'integrations' | 'members' | 'roles'

export function SettingsPage({
  data,
  openProfile,
  openTask,
}: {
  data: Workspace
  openProfile?: () => void
  openTask?: (idOrKey: string) => void
}) {
  const action = useAction()
  const [inviteLink, setInviteLink] = useState('')
  const isOwner = data.actor.role === 'OWNER'
  const canManageWorkspace =
    isOwner || Boolean(data.workspacePermissions?.includes('MANAGE_WORKSPACE'))
  const canManageMembers =
    isOwner || Boolean(data.workspacePermissions?.includes('MANAGE_MEMBERS_TEAMS'))

  const availableTabs: { id: SettingsTab; label: string; Icon: typeof Globe }[] = [
    ...(canManageWorkspace ? [{ id: 'branding' as const, label: 'Branding & URL', Icon: Globe }] : []),
    ...(canManageWorkspace ? [{ id: 'workflows' as const, label: 'Workflows', Icon: GitBranch }] : []),
    ...(canManageWorkspace ? [{ id: 'automations' as const, label: 'Automations', Icon: Zap }] : []),
    ...(canManageWorkspace ? [{ id: 'integrations' as const, label: 'Integrations', Icon: Activity }] : []),
    ...(canManageMembers ? [{ id: 'members' as const, label: 'Members & Invites', Icon: UserPlus }] : []),
    ...(isOwner || canManageWorkspace ? [{ id: 'roles' as const, label: 'Roles & Permissions', Icon: ShieldCheck }] : []),
  ]

  const [tab, setTab] = useState<SettingsTab>(availableTabs[0]?.id ?? 'branding')
  const activeTab = availableTabs.some(t => t.id === tab) ? tab : availableTabs[0]?.id

  const invitations = useQuery({
    queryKey: ['invitations'],
    queryFn: getInvitations,
    enabled: canManageMembers && activeTab === 'members',
  })

  async function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const email = new FormData(form).get('email')
    const result = await action.run(() => createInvitation(email), 'Invitation created.')
    if (result) {
      setInviteLink(inviteShareUrl(data.workspace, result.path))
      form.reset()
    }
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <div className="actions" style={{ gap: 10 }}>
            <h1>Workspace Settings</h1>
            <span className="pill">
              {data.actor.role === 'OWNER'
                ? 'Workspace Owner'
                : data.actor.role === 'ADMIN'
                  ? 'Workspace Admin'
                  : 'Member'}
            </span>
          </div>
          <p>Configure workspace branding, custom URLs, workflows, automations, members, and access roles.</p>
        </div>
        {openProfile && (
          <button type="button" onClick={openProfile}>
            <UserCircle size={15} /> My Profile &amp; Preferences
          </button>
        )}
      </div>

      {availableTabs.length > 0 && (
        <div className="toolbar" style={{ marginBottom: 4 }}>
          <div className="view-switch" role="tablist" aria-label="Workspace settings sections">
            {availableTabs.map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={activeTab === id}
                aria-pressed={activeTab === id}
                onClick={() => setTab(id)}
              >
                <Icon size={15} />
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      <Feedback value={action.feedback} />

      <div className="stack" style={{ gap: 16 }}>
        {activeTab === 'branding' && canManageWorkspace && (
          <WorkspaceBrandingCard data={data} action={action} />
        )}

        {activeTab === 'workflows' && canManageWorkspace && (
          <WorkflowManagerCard data={data} />
        )}

        {activeTab === 'automations' && canManageWorkspace && (
          <AutomationRulesCard data={data} />
        )}

        {activeTab === 'integrations' && canManageWorkspace && (
          <IntegrationsCard data={data} openTask={openTask} />
        )}

        {activeTab === 'members' && canManageMembers && (
          <section className="card panel stack">
            <div className="section-title">
              <UserPlus size={18} />
              <h2>Members &amp; Invitations</h2>
            </div>
            {data.users.map(user => (
              <div className="row item" key={user.id}>
                <div className="actions">
                  <Avatar name={user.name} size={28} />
                  <div>
                    <strong>
                      {user.name}
                      {user.id === data.actor.id ? ' (You)' : ''}
                    </strong>
                    <small>{user.email}</small>
                  </div>
                </div>
                {user.role === 'OWNER' ? (
                  <span className="pill">Owner</span>
                ) : isOwner ? (
                  <SelectField
                    ariaLabel={`Workspace role for ${user.name}`}
                    variant="inline"
                    align="end"
                    value={user.role ?? 'MEMBER'}
                    disabled={action.pending}
                    options={[
                      { value: 'ADMIN', label: 'Admin' },
                      { value: 'MEMBER', label: 'Member' },
                    ]}
                    onChange={next => {
                      void action.run(
                        () => updateMemberRole(user.id, next as 'ADMIN' | 'MEMBER'),
                        `Updated workspace role for ${user.name}.`,
                      )
                    }}
                  />
                ) : (
                  <span className="pill">{user.role === 'ADMIN' ? 'Admin' : 'Member'}</span>
                )}
              </div>
            ))}

            <form
              className="stack separated"
              onSubmit={async event => {
                event.preventDefault()
                const form = event.currentTarget
                const fields = new FormData(form)
                const ok = await action.run(
                  () =>
                    addMember({
                      name: String(fields.get('name')),
                      email: String(fields.get('email')),
                      password: String(fields.get('password')),
                      timezone: data.actor.timezone,
                    }),
                  'Teammate added to workspace.',
                )
                if (ok) form.reset()
              }}
            >
              <h3>Add teammate directly</h3>
              <div className="form-grid">
                <label>Name<input name="name" required placeholder="Alex Rivera" /></label>
                <label>Email<input type="email" name="email" required placeholder="alex@company.com" /></label>
              </div>
              <div className="row">
                <label className="grow">Initial password (min 10 chars)<input type="password" name="password" minLength={10} required /></label>
                <button className="primary" disabled={action.pending}>Add member</button>
              </div>
            </form>

            <form className="row separated" onSubmit={invite}>
              <label className="grow">
                Or create an invite link
                <input type="email" name="email" required placeholder="teammate@company.com" />
              </label>
              <button disabled={action.pending}>Create invite</button>
            </form>
            {inviteLink && (
              <div className="row">
                <label className="grow">
                  Invitation link
                  <input value={inviteLink} readOnly onFocus={event => event.target.select()} />
                </label>
                <button
                  aria-label="Copy invitation link"
                  onClick={() =>
                    void action.run(async () => {
                      await navigator.clipboard.writeText(inviteLink)
                      return true
                    }, 'Invitation copied.')
                  }
                >
                  <Copy size={15} /> Copy
                </button>
              </div>
            )}
            {!!invitations.data?.length && (
              <div className="stack separated">
                <h3>Pending invitations</h3>
                {invitations.data.map(item => (
                  <div className="row item" key={item.email}>
                    <div>
                      <strong>{item.email}</strong>
                      <small>Expires {new Date(item.expiresAt).toLocaleDateString()}</small>
                    </div>
                    <button
                      type="button"
                      className="icon"
                      aria-label={'Revoke invitation for ' + item.email}
                      onClick={() => void action.run(() => revokeInvitation(item.email), 'Invitation revoked.')}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {activeTab === 'roles' && (isOwner || canManageWorkspace) && (
          <RolesPermissionsMatrix data={data} />
        )}
      </div>
    </>
  )
}
