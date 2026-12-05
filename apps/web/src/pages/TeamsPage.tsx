import { Crown, FolderKanban, BookOpen, Plus, Search, ShieldCheck, Trash2, Users } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Avatar } from '../components/common/Avatar'
import { ConfirmDialog } from '../components/common/ConfirmDialog'
import { Dialog } from '../components/common/Dialog'
import { Feedback } from '../components/common/Feedback'
import { ColorSwatchPicker, LIST_COLORS } from '../components/lists/ColorSwatchPicker'
import { MultiSelectField } from '../components/ui/MultiSelectField'
import { SelectField } from '../components/ui/SelectField'
import { useAction } from '../hooks/useAction'
import {
  createTeam,
  deleteTeam,
  setTeamMembers,
  updateTeam,
} from '../services/workspace/workspace.api'
import type { TeamSummary, Workspace } from '../types/workspace'

function deriveTeamKey(name: string): string {
  const letters = name.replace(/[^a-zA-Z0-9]/g, '').toUpperCase()
  const base = /^[A-Z]/.test(letters) ? letters.slice(0, 6) : `T${letters.slice(0, 5)}`
  return base.length >= 2 ? base : `${base}TM`.slice(0, 3)
}

export function TeamsPage({
  data,
  openProject,
  openKnowledgeBase,
}: {
  data: Workspace
  openProject: (id: string) => void
  openKnowledgeBase: (key: string) => void
}) {
  const action = useAction()
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<TeamSummary | 'new' | null>(null)
  const [deleting, setDeleting] = useState<TeamSummary | null>(null)

  const [name, setName] = useState('')
  const [key, setKey] = useState('')
  const [keyEdited, setKeyEdited] = useState(false)
  const [description, setDescription] = useState('')
  const [color, setColor] = useState<string>(LIST_COLORS[0]!)
  const [leadId, setLeadId] = useState<string>('')
  const [memberIds, setMemberIds] = useState<string[]>([])

  const canManageTeams =
    data.actor.role === 'OWNER' ||
    Boolean(data.workspacePermissions?.includes('MANAGE_MEMBERS_TEAMS'))

  const teams = data.teams ?? []
  const term = search.trim().toLowerCase()
  const visibleTeams = term
    ? teams.filter(
        team =>
          team.name.toLowerCase().includes(term) ||
          team.key.toLowerCase().includes(term) ||
          team.description.toLowerCase().includes(term) ||
          team.members.some(m => m.user.name.toLowerCase().includes(term)),
      )
    : teams

  function openCreate() {
    setEditing('new')
    setName('')
    setKey('')
    setKeyEdited(false)
    setDescription('')
    setColor(LIST_COLORS[0]!)
    setLeadId(data.actor.id)
    setMemberIds([data.actor.id])
  }

  function openEdit(team: TeamSummary) {
    setEditing(team)
    setName(team.name)
    setKey(team.key)
    setKeyEdited(true)
    setDescription(team.description)
    setColor(team.color)
    setLeadId(team.leadId ?? '')
    setMemberIds(team.members.map(m => m.userId))
  }

  const effectiveKey = keyEdited ? key.toUpperCase() : deriveTeamKey(name)

  async function submitForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!name.trim()) return
    const finalMembers = leadId && !memberIds.includes(leadId) ? [leadId, ...memberIds] : memberIds

    if (editing === 'new') {
      const created = await action.run(
        () =>
          createTeam({
            name: name.trim(),
            key: effectiveKey || undefined,
            description: description.trim(),
            color,
            leadId: leadId || null,
            memberIds: finalMembers,
          }),
        'Team created.',
      )
      if (created) setEditing(null)
    } else if (editing) {
      const targetId = editing.id
      const updated = await action.run(async () => {
        await updateTeam(targetId, {
          name: name.trim(),
          key: effectiveKey || undefined,
          description: description.trim(),
          color,
          leadId: leadId || null,
        })
        return setTeamMembers(targetId, finalMembers)
      }, 'Team updated.')
      if (updated) setEditing(null)
    }
  }

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="page-heading">
        <div>
          <h1>Teams Directory</h1>
          <p>
            Organize members into engineering, product, QA, or operations teams to grant shared Project and Knowledge Base access and filter issues by team.
          </p>
        </div>
        <div className="actions">
          <div className="search-field">
            <Search size={14} />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search teams or members…"
              aria-label="Search teams"
            />
          </div>
          {canManageTeams && (
            <button type="button" className="primary" onClick={openCreate}>
              <Plus size={15} /> Create team
            </button>
          )}
        </div>
      </div>

      <Feedback value={action.feedback} />

      {!visibleTeams.length ? (
        <section className="card panel empty-state">
          <Users size={30} />
          <h3>{teams.length ? 'No matching teams' : 'No teams yet'}</h3>
          <p className="muted">
            {teams.length
              ? 'Try another search query.'
              : 'Create teams to assign whole groups to Projects, Knowledge Bases, and Issues.'}
          </p>
          {canManageTeams && !teams.length && (
            <button type="button" className="primary" onClick={openCreate}>
              <Plus size={15} /> Create your first team
            </button>
          )}
        </section>
      ) : (
        <div className="teams-grid">
          {visibleTeams.map(team => {
            const assignedProjects = data.projects.filter(
              p => !p.archivedAt && p.teamAccess?.some(ta => ta.teamId === team.id),
            )
            const assignedKbs = (data.knowledgeBases ?? []).filter(
              kb => !kb.archivedAt && kb.teams?.some(t => t.team.id === team.id),
            )

            return (
              <article className="card panel team-card stack" key={team.id} style={{ gap: 12 }}>
                <div className="row" style={{ alignItems: 'flex-start' }}>
                  <div className="actions" style={{ gap: 10 }}>
                    <span className="nav-code" style={{ background: team.color, fontSize: 11, padding: '3px 8px' }}>
                      {team.key}
                    </span>
                    <div>
                      <h2 style={{ margin: 0, fontSize: 16 }}>{team.name}</h2>
                      <small style={{ color: 'var(--ink-3)' }}>
                        {team.members.length} {team.members.length === 1 ? 'member' : 'members'}
                        {team._count?.tasks ? ` · ${team._count.tasks} open issues` : ''}
                      </small>
                    </div>
                  </div>
                  {canManageTeams && (
                    <div className="actions" style={{ gap: 4 }}>
                      <button type="button" onClick={() => openEdit(team)}>Edit</button>
                      <button
                        type="button"
                        className="icon ghost"
                        aria-label={`Delete ${team.name}`}
                        title={`Delete ${team.name}`}
                        onClick={() => setDeleting(team)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  )}
                </div>

                {team.description && (
                  <p className="muted" style={{ margin: 0, fontSize: 13 }}>{team.description}</p>
                )}

                <div className="stack" style={{ gap: 6 }}>
                  {team.lead && (
                    <div className="actions" style={{ fontSize: 12.5 }}>
                      <Crown size={13} style={{ color: 'var(--warning)' }} />
                      <span className="muted">Lead:</span>
                      <Avatar name={team.lead.name} size={18} />
                      <strong>{team.lead.name}</strong>
                    </div>
                  )}

                  <div className="actions" style={{ flexWrap: 'wrap', gap: 6 }}>
                    {team.members.slice(0, 6).map(m => (
                      <span className="pill" key={m.userId} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        <Avatar name={m.user.name} size={16} />
                        {m.user.name}
                      </span>
                    ))}
                    {team.members.length > 6 && (
                      <span className="pill">+{team.members.length - 6} more</span>
                    )}
                    {!team.members.length && <small className="muted">No members assigned yet</small>}
                  </div>
                </div>

                {(assignedProjects.length > 0 || assignedKbs.length > 0) && (
                  <div className="stack separated" style={{ gap: 6, paddingTop: 8 }}>
                    {assignedProjects.length > 0 && (
                      <div className="actions" style={{ flexWrap: 'wrap', gap: 6 }}>
                        <FolderKanban size={13} style={{ color: 'var(--ink-3)' }} />
                        {assignedProjects.map(proj => {
                          const roleName = proj.teamAccess?.find(ta => ta.teamId === team.id)?.roleDef.name
                          return (
                            <button
                              type="button"
                              key={proj.id}
                              className="chip"
                              onClick={() => openProject(proj.id)}
                              title={`Open ${proj.name}${roleName ? ` (${roleName})` : ''}`}
                            >
                              <span className="dot" style={{ background: proj.color }} />
                              <span>{proj.key}</span>
                              {roleName && (
                                <span style={{ color: 'var(--ink-3)', display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                                  <ShieldCheck size={11} /> {roleName}
                                </span>
                              )}
                            </button>
                          )
                        })}
                      </div>
                    )}
                    {assignedKbs.length > 0 && (
                      <div className="actions" style={{ flexWrap: 'wrap', gap: 6 }}>
                        <BookOpen size={13} style={{ color: 'var(--ink-3)' }} />
                        {assignedKbs.map(kb => (
                          <button
                            type="button"
                            key={kb.id}
                            className="chip"
                            onClick={() => openKnowledgeBase(kb.key)}
                            title={`Open Knowledge Base ${kb.name}`}
                          >
                            <span className="dot" style={{ background: kb.color }} />
                            <span>{kb.name}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </article>
            )
          })}
        </div>
      )}

      {editing && (
        <Dialog
          title={editing === 'new' ? 'Create Team' : `Edit Team · ${editing.name}`}
          close={() => setEditing(null)}
        >
          <form className="stack" onSubmit={submitForm}>
            <div className="form-grid">
              <label>
                Team name *
                <input
                  required
                  autoFocus
                  maxLength={100}
                  placeholder="e.g. Platform Engineering"
                  value={name}
                  onChange={e => setName(e.target.value)}
                />
              </label>
              <label>
                Team key *
                <input
                  required
                  maxLength={8}
                  style={{ textTransform: 'uppercase' }}
                  placeholder="PLAT"
                  value={effectiveKey}
                  onChange={e => {
                    setKeyEdited(true)
                    setKey(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                  }}
                />
              </label>
            </div>

            <label>
              Description
              <textarea
                rows={2}
                maxLength={500}
                placeholder="Responsibilities, ownership scope, or sprint cadence…"
                value={description}
                onChange={e => setDescription(e.target.value)}
              />
            </label>

            <ColorSwatchPicker value={color} onChange={setColor} />

            <label>
              Team Lead
              <SelectField
                ariaLabel="Team Lead"
                value={leadId}
                options={[
                  { value: '', label: 'No lead assigned' },
                  ...data.users.map(u => ({ value: u.id, label: `${u.name} (${u.email})` })),
                ]}
                onChange={next => {
                  setLeadId(next)
                  if (next && !memberIds.includes(next)) {
                    setMemberIds(prev => [...prev, next])
                  }
                }}
              />
            </label>

            <div className="task-field">
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-2)' }}>Team Members</span>
              <MultiSelectField
                ariaLabel="Team Members"
                placeholder="Add members to team…"
                value={memberIds}
                options={data.users.map(u => ({
                  value: u.id,
                  label: u.name,
                }))}
                onChange={next => {
                  setMemberIds(next)
                  if (leadId && !next.includes(leadId)) {
                    setLeadId('')
                  }
                }}
              />
            </div>

            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" onClick={() => setEditing(null)}>Cancel</button>
              <button type="submit" className="primary" disabled={action.pending || !name.trim()}>
                {editing === 'new' ? 'Create team' : 'Save changes'}
              </button>
            </div>
          </form>
        </Dialog>
      )}

      {deleting && (
        <ConfirmDialog
          title={`Delete “${deleting.name}”?`}
          message="This removes team access from projects and knowledge bases. Existing issues remain in the workspace."
          confirmLabel="Delete team"
          danger
          pending={action.pending}
          onCancel={() => setDeleting(null)}
          onConfirm={() => {
            void action
              .run(() => deleteTeam(deleting.id), 'Team deleted.')
              .then(() => setDeleting(null))
          }}
        />
      )}
    </div>
  )
}
