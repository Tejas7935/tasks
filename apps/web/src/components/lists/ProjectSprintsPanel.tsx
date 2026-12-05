import { useQuery } from '@tanstack/react-query'
import { CheckCircle2, Flag, Play, Plus, Rocket, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { allowedStatusesFor } from '../../constants/task'
import { useAction } from '../../hooks/useAction'
import { completeSprint, createSprint, deleteSprint, getProjectSprints, updateSprint } from '../../services/lists/lists.api'
import { updateTask } from '../../services/tasks/tasks.api'
import { type Task } from '../../types/tasks'
import { type Project, type Sprint, type Status } from '../../types/workspace'
import { readableDate } from '../../utils/format'
import { Avatar } from '../common/Avatar'
import { Dialog } from '../common/Dialog'
import { Empty, Feedback } from '../common/Feedback'
import { IssueTypeIcon } from '../common/IssueTypeBadge'
import { PriorityFlag } from '../common/PriorityFlag'
import { StatusBadge } from '../common/StatusBadge'
import { DatePicker } from '../ui/DatePicker'
import { SelectField } from '../ui/SelectField'

export function ProjectSprintsPanel({
  project,
  issues,
  statuses,
  canEdit,
  openTask,
  onCreateInSprint,
}: {
  project: Project
  issues: Task[]
  statuses: Status[]
  canEdit: boolean
  openTask: (id: string) => void
  onCreateInSprint: (sprintId?: string) => void
}) {
  const action = useAction()
  const sprintsQuery = useQuery({
    queryKey: ['project-sprints', project.id],
    queryFn: () => getProjectSprints(project.id),
  })
  const [modalSprint, setModalSprint] = useState<Sprint | 'new' | null>(null)
  const [completing, setCompleting] = useState<Sprint | null>(null)
  const [targetSprintId, setTargetSprintId] = useState('')
  const [sprintName, setSprintName] = useState('')
  const [sprintGoal, setSprintGoal] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')

  const sprints = sprintsQuery.data ?? []
  const openSprints = sprints.filter(s => s.state !== 'COMPLETED')
  const completedSprints = sprints.filter(s => s.state === 'COMPLETED')
  const topLevelIssues = issues.filter(item => item.issueType !== 'EPIC' && item.issueType !== 'SUBTASK')
  const backlogIssues = topLevelIssues.filter(item => !item.sprintId)

  function openCreateModal() {
    setSprintName(`Sprint ${sprints.length + 1}`)
    setSprintGoal('')
    setStartDate('')
    setEndDate('')
    setModalSprint('new')
  }

  function openEditModal(sprint: Sprint) {
    setSprintName(sprint.name)
    setSprintGoal(sprint.goal)
    setStartDate(sprint.startDate ?? '')
    setEndDate(sprint.endDate ?? '')
    setModalSprint(sprint)
  }

  async function saveSprintForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const payload = {
      name: sprintName.trim(),
      goal: sprintGoal.trim(),
      startDate: startDate || null,
      endDate: endDate || null,
    }
    const ok = modalSprint === 'new'
      ? await action.run(() => createSprint(project.id, payload), 'Sprint created.')
      : await action.run(() => updateSprint(project.id, (modalSprint as Sprint).id, payload), 'Sprint saved.')
    if (ok) setModalSprint(null)
  }

  const sprintMoveOptions = openSprints.map(s => ({
    value: s.id,
    label: s.state === 'ACTIVE' ? `${s.name} (Active)` : s.name,
  }))

  function renderIssueRow(issue: Task) {
    const allowed = allowedStatusesFor(statuses, issue.issueType)
    return (
      <div className="date-section-row" key={issue.id}>
        <div className="actions grow" style={{ minWidth: 0, gap: 8 }}>
          <IssueTypeIcon type={issue.issueType} size={14} />
          <span className="issue-key-chip">{issue.issueKey}</span>
          <button
            type="button"
            className={'task-name' + (issue.status.isComplete ? ' done' : '')}
            onClick={() => openTask(issue.issueKey)}
          >
            {issue.title}
          </button>
          {issue.epic && (
            <button type="button" className="epic-pill" onClick={() => openTask(issue.epic!.issueKey)}>
              <IssueTypeIcon type="EPIC" size={11} />
              {issue.epic.issueKey}
            </button>
          )}
          {issue.release && (
            <span className={'release-pill' + (issue.release.status === 'RELEASED' ? ' released' : '')}>
              <Rocket size={10} /> {issue.release.name}
            </span>
          )}
        </div>
        <div className="actions nowrap" style={{ gap: 8 }}>
          <PriorityFlag priority={issue.priority} />
          <SelectField
            ariaLabel={'Status for ' + issue.issueKey}
            value={issue.statusId}
            variant="badge"
            disabled={!canEdit || action.pending}
            renderTrigger={<StatusBadge status={issue.status} />}
            options={allowed.map(s => ({ value: s.id, label: s.name, color: s.color }))}
            onChange={statusId => void action.run(() => updateTask(issue.id, { version: issue.version, statusId }), 'Status updated.')}
          />
          {canEdit && (
            <SelectField
              ariaLabel={'Sprint for ' + issue.issueKey}
              value={issue.sprintId ?? ''}
              variant="inline"
              align="end"
              clearable
              clearLabel="Backlog"
              placeholder="Backlog"
              options={sprintMoveOptions}
              disabled={action.pending}
              onChange={next =>
                void action.run(
                  () => updateTask(issue.id, { version: issue.version, sprintId: next || null }),
                  next ? 'Moved to sprint.' : 'Moved to backlog.',
                )
              }
            />
          )}
          {issue.assignee && <Avatar name={issue.assignee.name} size={22} />}
        </div>
      </div>
    )
  }

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="row">
        <div>
          <h2 style={{ fontSize: 15 }}>Backlog &amp; Sprints</h2>
          <small>Plan upcoming sprints, start one active sprint at a time, and assign issues from Backlog.</small>
        </div>
        {canEdit && (
          <button type="button" className="primary" onClick={openCreateModal}>
            <Plus size={15} strokeWidth={2.5} /> Create sprint
          </button>
        )}
      </div>

      <Feedback value={action.feedback || sprintsQuery.error?.message} />

      {openSprints.map(sprint => {
        const sprintIssues = topLevelIssues.filter(item => item.sprintId === sprint.id)
        const doneCount = sprintIssues.filter(item => item.status.isComplete).length
        const isActive = sprint.state === 'ACTIVE'
        return (
          <section className="sprint-section" key={sprint.id}>
            <div className="sprint-section-head">
              <div className="stack" style={{ gap: 3 }}>
                <div className="actions">
                  <span className={'sprint-badge ' + sprint.state.toLowerCase()}>{sprint.state}</span>
                  <strong style={{ fontSize: 14 }}>{sprint.name}</strong>
                  <span className="pill">{doneCount}/{sprintIssues.length} done</span>
                  {(sprint.startDate || sprint.endDate) && (
                    <small>
                      {sprint.startDate ? readableDate(sprint.startDate) : '—'} → {sprint.endDate ? readableDate(sprint.endDate) : '—'}
                    </small>
                  )}
                </div>
                {sprint.goal && <small>{sprint.goal}</small>}
              </div>
              {canEdit && (
                <div className="actions">
                  <button type="button" onClick={() => onCreateInSprint(sprint.id)}>
                    <Plus size={14} /> Add issue
                  </button>
                  <button type="button" className="ghost" onClick={() => openEditModal(sprint)}>
                    Edit
                  </button>
                  {isActive ? (
                    <button
                      type="button"
                      className="primary"
                      onClick={() => {
                        setTargetSprintId(openSprints.find(s => s.id !== sprint.id)?.id ?? '')
                        setCompleting(sprint)
                      }}
                    >
                      <CheckCircle2 size={14} /> Complete sprint
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="secondary"
                        disabled={action.pending}
                        onClick={() =>
                          void action.run(() => updateSprint(project.id, sprint.id, { state: 'ACTIVE' }), `${sprint.name} started.`)
                        }
                      >
                        <Play size={13} /> Start sprint
                      </button>
                      <button
                        type="button"
                        className="icon"
                        aria-label={'Delete ' + sprint.name}
                        onClick={() => void action.run(() => deleteSprint(project.id, sprint.id), 'Sprint deleted.')}
                      >
                        <Trash2 size={14} />
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
            {sprintIssues.length ? (
              <div>{sprintIssues.map(renderIssueRow)}</div>
            ) : (
              <div style={{ padding: 16 }}>
                <p className="muted">No issues in this sprint yet. Move issues from Backlog or click Add issue.</p>
              </div>
            )}
          </section>
        )
      })}

      <section className="sprint-section">
        <div className="sprint-section-head">
          <div className="actions">
            <Flag size={14} color="var(--ink-3)" />
            <strong style={{ fontSize: 14 }}>Backlog</strong>
            <span className="date-section-count">{backlogIssues.length}</span>
          </div>
          {canEdit && (
            <button type="button" onClick={() => onCreateInSprint(undefined)}>
              <Plus size={14} /> Create backlog issue
            </button>
          )}
        </div>
        {backlogIssues.length ? (
          <div>{backlogIssues.map(renderIssueRow)}</div>
        ) : (
          <div style={{ padding: 18 }}>
            <Empty>Backlog is empty — all Stories, Tasks, and Bugs are scheduled into sprints.</Empty>
          </div>
        )}
      </section>

      {completedSprints.length > 0 && (
        <section className="card panel stack">
          <h3>Completed sprints ({completedSprints.length})</h3>
          {completedSprints.map(s => (
            <div className="row item" key={s.id}>
              <div className="actions">
                <span className="sprint-badge completed">Completed</span>
                <strong>{s.name}</strong>
                {s.goal && <small>· {s.goal}</small>}
              </div>
              <small>
                {s.completedCount ?? 0}/{s.totalCount ?? 0} issues resolved
              </small>
            </div>
          ))}
        </section>
      )}

      {modalSprint && (
        <Dialog title={modalSprint === 'new' ? 'Create Sprint' : 'Edit Sprint'} close={() => setModalSprint(null)}>
          <form className="stack" onSubmit={saveSprintForm}>
            <label>
              Sprint name *
              <input value={sprintName} onChange={e => setSprintName(e.target.value)} required autoFocus />
            </label>
            <label>
              Sprint goal
              <textarea value={sprintGoal} onChange={e => setSprintGoal(e.target.value)} rows={2} placeholder="What should the team ship in this sprint?" />
            </label>
            <div className="form-grid">
              <div className="task-field">
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-2)' }}>Start date</span>
                <DatePicker value={startDate} onChange={setStartDate} placeholder="Start date" />
              </div>
              <div className="task-field">
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-2)' }}>End date</span>
                <DatePicker value={endDate} onChange={setEndDate} placeholder="End date" />
              </div>
            </div>
            <Feedback value={action.feedback} />
            <div className="modal-footer">
              <button type="button" onClick={() => setModalSprint(null)}>Cancel</button>
              <button type="submit" className="primary" disabled={!sprintName.trim() || action.pending}>
                {modalSprint === 'new' ? 'Create sprint' : 'Save sprint'}
              </button>
            </div>
          </form>
        </Dialog>
      )}

      {completing && (() => {
        const sprintIssues = topLevelIssues.filter(item => item.sprintId === completing.id)
        const openCount = sprintIssues.filter(item => !item.status.isComplete).length
        const doneCount = sprintIssues.length - openCount
        const otherSprints = openSprints.filter(s => s.id !== completing.id)
        return (
          <Dialog title={`Complete ${completing.name}`} close={() => setCompleting(null)}>
            <div className="stack">
              <p>
                <strong>{doneCount}</strong> resolved {doneCount === 1 ? 'issue' : 'issues'} completed;{' '}
                <strong>{openCount}</strong> open {openCount === 1 ? 'issue' : 'issues'} remaining.
              </p>
              {openCount > 0 && (
                <label>
                  Move incomplete issues to
                  <SelectField
                    ariaLabel="Move incomplete issues to"
                    value={targetSprintId}
                    clearable
                    clearLabel="Backlog"
                    placeholder="Backlog"
                    options={otherSprints.map(s => ({ value: s.id, label: s.name }))}
                    onChange={setTargetSprintId}
                  />
                </label>
              )}
              <div className="modal-footer">
                <button type="button" onClick={() => setCompleting(null)}>Cancel</button>
                <button
                  type="button"
                  className="primary"
                  disabled={action.pending}
                  onClick={async () => {
                    const ok = await action.run(
                      () => completeSprint(project.id, completing.id, targetSprintId || null),
                      `${completing.name} completed.`,
                    )
                    if (ok) setCompleting(null)
                  }}
                >
                  Complete sprint
                </button>
              </div>
            </div>
          </Dialog>
        )
      })()}
    </div>
  )
}
