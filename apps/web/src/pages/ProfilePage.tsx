import { Bell, FolderKanban, Settings, Shield, Sparkles, UserCircle, Users } from 'lucide-react'
import { Avatar } from '../components/common/Avatar'
import { Feedback } from '../components/common/Feedback'
import { ProfileAvatarField } from '../components/settings/ProfileAvatarField'
import { useAction } from '../hooks/useAction'
import { updateProfile } from '../services/workspace/workspace.api'
import type { Workspace } from '../types/workspace'

const notificationKinds: [string, string][] = [
  ['assigned', 'Issue assignments'],
  ['status', 'Status changes on your issues'],
  ['comment', 'Comments on your issues'],
  ['mention', 'Mentions'],
  ['reminder', 'Scheduled reminders'],
  ['due', 'Tasks due soon'],
  ['overdue', 'Overdue tasks'],
  ['dependency', 'Completed blockers'],
]

export function ProfilePage({
  data,
  openSettings,
  openProject,
  startTour,
}: {
  data: Workspace
  openSettings?: () => void
  openProject?: (id: string) => void
  startTour?: () => void
}) {
  const action = useAction()
  const isOwner = data.actor.role === 'OWNER'
  const canManageWorkspace =
    isOwner || Boolean(data.workspacePermissions?.includes('MANAGE_WORKSPACE'))
  const canManageMembers =
    isOwner || Boolean(data.workspacePermissions?.includes('MANAGE_MEMBERS_TEAMS'))

  const myTeams = (data.teams ?? []).filter(team =>
    team.members.some(member => member.userId === data.actor.id),
  )
  const myProjects = data.projects.filter(project => !project.archivedAt)

  return (
    <>
      <div className="page-heading">
        <div className="actions" style={{ gap: 14 }}>
          <Avatar name={data.actor.name} size={46} />
          <div>
            <div className="actions" style={{ gap: 10 }}>
              <h1>{data.actor.name}</h1>
              <span className="pill">
                {data.actor.role === 'OWNER'
                  ? 'Workspace Owner'
                  : data.actor.role === 'ADMIN'
                    ? 'Workspace Admin'
                    : 'Member'}
              </span>
            </div>
            <p>{data.actor.email} · Personal profile, avatar, timezone, and notification preferences.</p>
          </div>
        </div>
        <div className="actions">
          {startTour && (
            <button type="button" onClick={startTour}>
              <Sparkles size={15} /> Product tour
            </button>
          )}
          {(canManageWorkspace || canManageMembers) && openSettings && (
            <button type="button" onClick={openSettings}>
              <Settings size={15} /> Workspace Settings
            </button>
          )}
        </div>
      </div>

      <Feedback value={action.feedback} />

      <div className="settings-grid">
        <section className="card panel stack">
          <div className="section-title">
            <UserCircle size={18} />
            <h2>Personal profile</h2>
          </div>
          <ProfileAvatarField actor={data.actor} action={action} />
          <form
            className="stack"
            onSubmit={event => {
              event.preventDefault()
              const fields = new FormData(event.currentTarget)
              void action.run(
                () =>
                  updateProfile({
                    name: fields.get('name'),
                    timezone: fields.get('timezone'),
                  }),
                'Profile saved.',
              )
            }}
          >
            <label>
              Full name
              <input name="name" defaultValue={data.actor.name} required />
            </label>
            <label>
              Email address
              <input value={data.actor.email} disabled readOnly />
            </label>
            <label>
              Timezone
              <input
                name="timezone"
                defaultValue={data.actor.timezone}
                placeholder="Asia/Kolkata"
                list="profile-timezones"
                required
              />
            </label>
            <datalist id="profile-timezones">
              {['UTC', ...Intl.supportedValuesOf('timeZone'), 'Asia/Kolkata'].map(zone => (
                <option key={zone} value={zone} />
              ))}
            </datalist>
            <button className="primary" disabled={action.pending}>Save profile</button>
          </form>
        </section>

        <section className="card panel stack">
          <div className="section-title">
            <Bell size={18} />
            <h2>Notification preferences</h2>
          </div>
          <p className="muted">Choose which activity updates notify your inbox across projects.</p>
          <form
            className="stack"
            onSubmit={event => {
              event.preventDefault()
              const selected = new FormData(event.currentTarget)
              const notificationPrefs = Object.fromEntries(
                notificationKinds.map(([id]) => [id, selected.has(id)]),
              )
              void action.run(() => updateProfile({ notificationPrefs }), 'Notification preferences saved.')
            }}
          >
            {notificationKinds.map(([id, label]) => (
              <label className="check" key={id}>
                <input
                  type="checkbox"
                  name={id}
                  defaultChecked={data.settings.notificationPrefs[id] !== false}
                />
                {label}
              </label>
            ))}
            <button disabled={action.pending}>Save preferences</button>
          </form>
        </section>

        <section className="card panel stack" style={{ gridColumn: '1 / -1' }}>
          <div className="section-title">
            <Shield size={18} />
            <h2>Workspace access & memberships</h2>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16 }}>
            <div className="stack" style={{ gap: 8 }}>
              <strong style={{ fontSize: 13 }}>
                <Users size={14} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
                Teams ({myTeams.length})
              </strong>
              {myTeams.length === 0 ? (
                <p className="muted" style={{ fontSize: 12.5 }}>You are not a member of any team yet.</p>
              ) : (
                <div className="chip-bar">
                  {myTeams.map(team => (
                    <span key={team.id} className="pill">
                      <span className="pill-dot" style={{ background: team.color }} />
                      {team.name} ({team.key})
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="stack" style={{ gap: 8 }}>
              <strong style={{ fontSize: 13 }}>
                <FolderKanban size={14} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
                Accessible projects ({myProjects.length})
              </strong>
              {myProjects.length === 0 ? (
                <p className="muted" style={{ fontSize: 12.5 }}>No active projects accessible yet.</p>
              ) : (
                <div className="chip-bar">
                  {myProjects.map(project => (
                    <button
                      key={project.id}
                      type="button"
                      className="pill"
                      onClick={() => openProject?.(project.id)}
                    >
                      <span className="pill-dot" style={{ background: project.color }} />
                      {project.key} · {project.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
    </>
  )
}
