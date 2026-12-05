import { useQuery } from '@tanstack/react-query'
import { Archive, ArrowUpRight, Check, Copy, GitBranch, Plus, RotateCcw, Send, Terminal, Trash2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { issueTypeLabels, priorities, topLevelIssueTypes } from '../../constants/task'
import { type Action } from '../../hooks/useAction'
import { saveTemplate } from '../../services/library/library.api'
import { archiveTask, deleteDraft, fetchTasks, updateTask } from '../../services/tasks/tasks.api'
import { type IssueType, type Priority, type TaskDetails } from '../../types/tasks'
import { type Status, type WorkflowTransitionDef, type Workspace } from '../../types/workspace'
import { type BranchPrefix, defaultBranchPrefix, formatDuration, readableDate, suggestGitBranch, titleCase } from '../../utils/format'
import { hasProjectPermission, hasWorkspacePermission } from '../../utils/permissions'
import { findWorkflowTransition, getAllowedTargetStatuses, getProjectStatuses, transitionNeedsDialog } from '../../utils/workflow'
import { Avatar } from '../common/Avatar'
import { ConfirmDialog } from '../common/ConfirmDialog'
import { IssueTypeBadge, IssueTypeIcon } from '../common/IssueTypeBadge'
import { PriorityFlag } from '../common/PriorityFlag'
import { StatusBadge } from '../common/StatusBadge'
import { DatePicker } from '../ui/DatePicker'
import { MultiSelectField } from '../ui/MultiSelectField'
import { SelectField } from '../ui/SelectField'
import { TransitionDialog } from './TransitionDialog'

/**
 * Right-hand Jira Details & Actions sidebar displaying all editable issue fields.
 */
export function IssueDetailsSidebar({
  task,
  data,
  action,
  openTask,
  openProject,
  onDeleted,
}: {
  task: TaskDetails
  data: Workspace
  action: Action
  openTask: (idOrKey: string) => void
  openProject: (id: string) => void
  onDeleted: () => void
}) {
  const [tagInput, setTagInput] = useState('')
  const [estimateInput, setEstimateInput] = useState(() => (task.estimatedMinutes != null ? String(task.estimatedMinutes) : ''))
  const [actualInput, setActualInput] = useState(() => (task.actualMinutes != null ? String(task.actualMinutes) : ''))
  const [template, setTemplate] = useState('')
  const [confirmMode, setConfirmMode] = useState<'archive' | 'discard' | null>(null)
  const [branchPrefix, setBranchPrefix] = useState<BranchPrefix>(() => defaultBranchPrefix(task.issueType))
  const [copiedBranch, setCopiedBranch] = useState<'branch' | 'cmd' | null>(null)
  const [pendingTransition, setPendingTransition] = useState<{
    toStatus: Status
    transition?: WorkflowTransitionDef
  } | null>(null)
  const [transitionError, setTransitionError] = useState('')

  useEffect(() => {
    setEstimateInput(task.estimatedMinutes != null ? String(task.estimatedMinutes) : '')
  }, [task.id, task.estimatedMinutes])

  useEffect(() => {
    setBranchPrefix(defaultBranchPrefix(task.issueType))
    setCopiedBranch(null)
  }, [task.id, task.issueType])

  useEffect(() => {
    setActualInput(task.actualMinutes != null ? String(task.actualMinutes) : '')
  }, [task.id, task.actualMinutes])

  const editable = task.canEdit && !task.archivedAt
  const canTransition = (task.canEdit || Boolean(task.canTransition)) && !task.archivedAt

  const epicsQuery = useQuery({
    queryKey: ['project-epics', task.projectId],
    queryFn: () => fetchTasks({ projectId: task.projectId, issueType: 'EPIC', scope: 'active', sort: 'newest' }, 0, 'table'),
    enabled: editable && task.issueType !== 'EPIC' && task.issueType !== 'SUBTASK',
  })

  const availableProjects = data.projects.filter(
    project => !project.archivedAt && hasProjectPermission(data, project, 'CREATE_ISSUES'),
  )
  const linkableProjects = data.projects.filter(p => !p.archivedAt && p.id !== task.projectId)
  const currentProject = data.projects.find(p => p.id === task.projectId)
  const projectSprints = currentProject?.sprints ?? []
  const projectReleases = currentProject?.releases ?? []
  const validStatuses = getAllowedTargetStatuses(data, task)
  const allProjectStatuses = getProjectStatuses(data, task.projectId, task.issueType)
  const canChangeType = editable && task.issueType !== 'SUBTASK' && !(task._count?.epicChildren) && !(task._count?.subtasks)

  const epicOptions = (epicsQuery.data?.items ?? [])
    .filter(ep => ep.id !== task.id)
    .map(ep => ({ value: ep.id, label: `${ep.issueKey} · ${ep.title}`, color: ep.status.color }))

  const linkedIds = task.linkedProjects?.map(lp => lp.project.id) ?? []

  function patch(fields: Record<string, unknown>, message: string) {
    void action.run(() => updateTask(task.id, { version: task.version, ...fields }), message)
  }

  function commitMinutes(field: 'estimatedMinutes' | 'actualMinutes', raw: string) {
    const trimmed = raw.trim()
    const next = trimmed === '' ? null : Math.max(0, Math.min(1000000, Math.round(Number(trimmed))))
    if (Number.isNaN(next)) return
    if (next === (task[field] ?? null)) return
    patch({ [field]: next }, field === 'estimatedMinutes' ? 'Estimate updated.' : 'Logged time updated.')
  }

  function addTag() {
    const nextTag = tagInput.trim().replace(/^#/, '')
    if (!nextTag) return
    if (!task.tags.includes(nextTag)) {
      patch({ tags: [...task.tags, nextTag] }, `Tag #${nextTag} added.`)
    }
    setTagInput('')
  }

  function removeTag(tag: string) {
    patch({ tags: task.tags.filter(t => t !== tag) }, `Tag #${tag} removed.`)
  }

  return (
    <aside className="issue-page-right stack">
      <section className="card panel stack" style={{ gap: 14 }}>
        <div className="row">
          <h2>Details</h2>
          {editable && task.draft && (
            <button
              type="button"
              className="primary"
              style={{ minHeight: 28, padding: '0 10px', fontSize: 12 }}
              disabled={action.pending}
              onClick={() => patch({ draft: false }, 'Issue published.')}
            >
              <Send size={12} /> Publish
            </button>
          )}
        </div>

        <div className="jira-details-grid">
          <span className="jira-detail-label">Status</span>
          <div className="jira-detail-value">
            <SelectField
              ariaLabel="Issue status"
              value={task.statusId}
              variant="badge"
              disabled={action.pending || !canTransition}
              renderTrigger={<StatusBadge status={task.status} />}
              options={validStatuses.map(status => ({
                value: status.id,
                label: status.name,
                color: status.color,
              }))}
              onChange={statusId => {
                if (!statusId || statusId === task.statusId) return
                const toStatus = allProjectStatuses.find(s => s.id === statusId)
                const transition = findWorkflowTransition(data, task, statusId)
                if (toStatus && transitionNeedsDialog(task, toStatus, transition)) {
                  setTransitionError('')
                  setPendingTransition({ toStatus, transition })
                } else {
                  patch({ statusId }, 'Status updated.')
                }
              }}
            />
          </div>

          {(task.resolution || task.status.isComplete) && (
            <>
              <span className="jira-detail-label">Resolution</span>
              <div className="jira-detail-value">
                {editable ? (
                  <SelectField
                    ariaLabel="Issue resolution"
                    variant="inline"
                    clearable
                    clearLabel="Unresolved"
                    placeholder="Unresolved"
                    value={task.resolution ?? ''}
                    disabled={action.pending}
                    options={[
                      { value: 'FIXED', label: 'Fixed' },
                      { value: 'DONE', label: 'Done' },
                      { value: 'WONT_DO', label: 'Won’t Do' },
                      { value: 'DUPLICATE', label: 'Duplicate' },
                      { value: 'CANNOT_REPRODUCE', label: 'Cannot Reproduce' },
                    ]}
                    onChange={res => patch({ resolution: res || null }, 'Resolution updated.')}
                  />
                ) : (
                  <span className="pill">{task.resolution ? titleCase(task.resolution.replace(/_/g, ' ')) : 'Unresolved'}</span>
                )}
              </div>
            </>
          )}

          <span className="jira-detail-label">Assignee</span>
          <div className="jira-detail-value">
            {editable ? (
              <SelectField
                ariaLabel="Assignee"
                variant="inline"
                searchable
                clearable
                clearLabel="Unassigned"
                placeholder="Unassigned"
                searchPlaceholder="Search teammate…"
                options={data.users.map(u => ({ value: u.id, label: u.name, sublabel: u.email, avatarName: u.name }))}
                value={task.assigneeId ?? ''}
                disabled={action.pending}
                onChange={assigneeId => patch({ assigneeId: assigneeId || null }, 'Assignee updated.')}
              />
            ) : task.assignee ? (
              <span className="actions" style={{ gap: 6 }}>
                <Avatar name={task.assignee.name} size={20} />
                <span>{task.assignee.name}</span>
              </span>
            ) : (
              <span className="muted">Unassigned</span>
            )}
          </div>

          <span className="jira-detail-label">Reporter</span>
          <div className="jira-detail-value">
            {editable ? (
              <SelectField
                ariaLabel="Reporter"
                variant="inline"
                searchable
                placeholder="Select reporter"
                searchPlaceholder="Search teammate…"
                options={data.users.map(u => ({ value: u.id, label: u.name, sublabel: u.email, avatarName: u.name }))}
                value={task.creator.id}
                disabled={action.pending}
                onChange={creatorId => {
                  if (creatorId && creatorId !== task.creator.id) patch({ creatorId }, 'Reporter updated.')
                }}
              />
            ) : (
              <span className="actions" style={{ gap: 6 }}>
                <Avatar name={task.creator.name} size={20} />
                <span>{task.creator.name}</span>
              </span>
            )}
          </div>

          <span className="jira-detail-label">Team</span>
          <div className="jira-detail-value">
            {editable ? (
              <SelectField
                ariaLabel="Team"
                variant="inline"
                searchable
                clearable
                clearLabel="No team"
                placeholder="No team"
                searchPlaceholder="Search teams…"
                options={(data.teams ?? []).map(t => ({
                  value: t.id,
                  label: `${t.name} (${t.key})`,
                  color: t.color,
                }))}
                value={task.teamId ?? ''}
                disabled={action.pending}
                onChange={teamId => patch({ teamId: teamId || null }, 'Team updated.')}
              />
            ) : task.team ? (
              <span className="pill">
                <span className="pill-dot" style={{ background: task.team.color }} />
                {task.team.name} ({task.team.key})
              </span>
            ) : (
              <span className="muted">None</span>
            )}
          </div>

          <span className="jira-detail-label">Priority</span>
          <div className="jira-detail-value">
            {editable ? (
              <SelectField
                ariaLabel="Priority"
                variant="badge"
                disabled={action.pending}
                value={task.priority}
                renderTrigger={<PriorityFlag priority={task.priority} />}
                options={priorities.map(p => ({ value: p, label: titleCase(p) }))}
                onChange={next => {
                  if (next && next !== task.priority) patch({ priority: next as Priority }, 'Priority updated.')
                }}
              />
            ) : (
              <PriorityFlag priority={task.priority} />
            )}
          </div>

          <span className="jira-detail-label">Project</span>
          <div className="jira-detail-value">
            {editable && task.issueType !== 'SUBTASK' && availableProjects.length > 0 ? (
              <SelectField
                ariaLabel="Primary project"
                variant="inline"
                searchable
                disabled={action.pending}
                options={availableProjects.map(p => ({ value: p.id, label: `${p.name} (${p.key})`, color: p.color }))}
                value={task.projectId}
                onChange={projectId => {
                  if (projectId && projectId !== task.projectId) patch({ projectId }, 'Project updated.')
                }}
              />
            ) : (
              <button type="button" className="pill" onClick={() => openProject(task.projectId)}>
                <span className="pill-dot" style={{ background: task.project.color }} />
                {task.project.name} ({task.project.key})
              </button>
            )}
          </div>

          <span className="jira-detail-label">Linked projects</span>
          <div className="jira-detail-value">
            {editable ? (
              <MultiSelectField
                ariaLabel="Linked projects"
                placeholder="Link projects…"
                searchPlaceholder="Search projects…"
                disabled={action.pending}
                options={linkableProjects.map(p => ({ value: p.id, label: `${p.name} (${p.key})`, color: p.color }))}
                value={linkedIds}
                onChange={nextIds => patch({ linkedProjectIds: nextIds }, 'Linked projects updated.')}
              />
            ) : task.linkedProjects?.length ? (
              <div className="actions" style={{ gap: 5 }}>
                {task.linkedProjects.map(({ project: lp }) => (
                  <button key={lp.id} type="button" className="pill" onClick={() => openProject(lp.id)}>
                    <span className="pill-dot" style={{ background: lp.color }} />
                    {lp.key}
                  </button>
                ))}
              </div>
            ) : (
              <span className="muted">None</span>
            )}
          </div>

          <span className="jira-detail-label">Issue type</span>
          <div className="jira-detail-value">
            {canChangeType ? (
              <SelectField
                ariaLabel="Issue type"
                variant="badge"
                disabled={action.pending}
                value={task.issueType}
                renderTrigger={<IssueTypeBadge type={task.issueType} />}
                options={topLevelIssueTypes.map(t => ({ value: t, label: issueTypeLabels[t] }))}
                onChange={next => {
                  const nextType = next as IssueType
                  if (nextType === task.issueType) return
                  const nextStatuses = getProjectStatuses(data, task.projectId, nextType)
                  const keepStatus = nextStatuses.some(s => s.id === task.statusId)
                  patch(
                    {
                      issueType: nextType,
                      ...(nextType === 'EPIC' ? { epicId: null, sprintId: null, releaseId: null } : {}),
                      ...(!keepStatus && nextStatuses[0] ? { statusId: nextStatuses[0].id } : {}),
                    },
                    `Changed to ${issueTypeLabels[nextType]}.`,
                  )
                }}
              />
            ) : (
              <IssueTypeBadge type={task.issueType} />
            )}
          </div>

          {task.parent && (
            <>
              <span className="jira-detail-label">Parent</span>
              <div className="jira-detail-value">
                <button type="button" className="epic-pill" onClick={() => openTask(task.parent!.issueKey)}>
                  <IssueTypeIcon type={task.parent.issueType} size={11} />
                  {task.parent.issueKey} · {task.parent.title}
                </button>
              </div>
            </>
          )}

          {task.issueType !== 'EPIC' && task.issueType !== 'SUBTASK' && (
            <>
              <span className="jira-detail-label">Parent Epic</span>
              <div className="jira-detail-value">
                {editable ? (
                  <div className="actions" style={{ gap: 4, flexWrap: 'nowrap' }}>
                    <div className="grow" style={{ minWidth: 0 }}>
                      <SelectField
                        ariaLabel="Parent Epic"
                        variant="inline"
                        searchable
                        clearable
                        clearLabel="No Epic"
                        placeholder="No Epic"
                        searchPlaceholder="Search Epics…"
                        disabled={action.pending}
                        options={epicOptions}
                        value={task.epicId ?? ''}
                        onChange={epicId => patch({ epicId: epicId || null }, 'Parent Epic updated.')}
                      />
                    </div>
                    {task.epic && (
                      <button
                        type="button"
                        className="icon"
                        style={{ width: 28, minWidth: 28, height: 28, minHeight: 28 }}
                        title={`Open ${task.epic.issueKey}`}
                        aria-label={`Open ${task.epic.issueKey}`}
                        onClick={() => openTask(task.epic!.issueKey)}
                      >
                        <ArrowUpRight size={13} />
                      </button>
                    )}
                  </div>
                ) : task.epic ? (
                  <button type="button" className="epic-pill" onClick={() => openTask(task.epic!.issueKey)}>
                    <IssueTypeIcon type="EPIC" size={11} />
                    {task.epic.issueKey} · {task.epic.title}
                  </button>
                ) : (
                  <span className="muted">None</span>
                )}
              </div>

              <span className="jira-detail-label">Sprint</span>
              <div className="jira-detail-value">
                {editable ? (
                  <SelectField
                    ariaLabel="Sprint"
                    variant="inline"
                    clearable
                    clearLabel="Backlog"
                    placeholder="Backlog"
                    disabled={action.pending}
                    options={projectSprints.map(s => ({
                      value: s.id,
                      label: s.state === 'ACTIVE' ? `${s.name} (Active)` : s.name,
                    }))}
                    value={task.sprintId ?? ''}
                    onChange={sprintId => patch({ sprintId: sprintId || null }, sprintId ? 'Moved to sprint.' : 'Moved to backlog.')}
                  />
                ) : (
                  <span>{task.sprint?.name ?? 'Backlog'}</span>
                )}
              </div>

              <span className="jira-detail-label">Fix version</span>
              <div className="jira-detail-value">
                {editable ? (
                  <SelectField
                    ariaLabel="Fix version"
                    variant="inline"
                    clearable
                    clearLabel="None"
                    placeholder="No release"
                    disabled={action.pending}
                    options={projectReleases.map(r => ({ value: r.id, label: r.name }))}
                    value={task.releaseId ?? ''}
                    onChange={releaseId => patch({ releaseId: releaseId || null }, 'Fix version updated.')}
                  />
                ) : (
                  <span>{task.release?.name ?? 'None'}</span>
                )}
              </div>
            </>
          )}

          <span className="jira-detail-label">Start date</span>
          <div className="jira-detail-value">
            {editable ? (
              <DatePicker
                variant="inline"
                ariaLabel="Start date"
                placeholder="Set start date"
                disabled={action.pending}
                value={task.startDate ?? ''}
                onChange={startDate => patch({ startDate: startDate || null }, 'Start date updated.')}
              />
            ) : (
              <span>{task.startDate ? readableDate(task.startDate) : '—'}</span>
            )}
          </div>

          <span className="jira-detail-label">Due date</span>
          <div className="jira-detail-value">
            {editable ? (
              <DatePicker
                variant="inline"
                ariaLabel="Due date"
                placeholder="Set due date"
                disabled={action.pending}
                value={task.dueDate ?? ''}
                onChange={dueDate => patch({ dueDate: dueDate || null }, 'Due date updated.')}
              />
            ) : (
              <span>{task.dueDate ? readableDate(task.dueDate) : '—'}</span>
            )}
          </div>

          <span className="jira-detail-label">Tags</span>
          <div className="jira-detail-value stack" style={{ gap: 6 }}>
            {task.tags.length > 0 && (
              <div className="actions" style={{ gap: 5 }}>
                {task.tags.map(tag => (
                  <span className="pill" key={tag}>
                    #{tag}
                    {editable && (
                      <button
                        type="button"
                        className="icon ghost"
                        style={{ width: 15, minWidth: 15, height: 15, minHeight: 15, padding: 0 }}
                        aria-label={`Remove tag ${tag}`}
                        onClick={() => removeTag(tag)}
                      >
                        <X size={10} />
                      </button>
                    )}
                  </span>
                ))}
              </div>
            )}
            {editable ? (
              <div className="actions" style={{ gap: 4, flexWrap: 'nowrap' }}>
                <input
                  type="text"
                  value={tagInput}
                  placeholder="Add tag…"
                  maxLength={40}
                  style={{ minHeight: 28, fontSize: 12 }}
                  onChange={event => setTagInput(event.target.value)}
                  onKeyDown={event => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      addTag()
                    }
                  }}
                />
                {tagInput.trim() && (
                  <button type="button" className="icon secondary" style={{ width: 28, minWidth: 28, height: 28, minHeight: 28 }} onClick={addTag}>
                    <Plus size={13} />
                  </button>
                )}
              </div>
            ) : !task.tags.length ? (
              <span className="muted">None</span>
            ) : null}
          </div>

          <span className="jira-detail-label">Estimate</span>
          <div className="jira-detail-value">
            {editable ? (
              <div className="actions" style={{ gap: 6, flexWrap: 'nowrap' }}>
                <input
                  type="number"
                  min={0}
                  max={1000000}
                  placeholder="Minutes"
                  aria-label="Estimated minutes"
                  style={{ minHeight: 28, fontSize: 12, width: 96 }}
                  value={estimateInput}
                  onChange={event => setEstimateInput(event.target.value)}
                  onBlur={() => commitMinutes('estimatedMinutes', estimateInput)}
                  onKeyDown={event => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      commitMinutes('estimatedMinutes', estimateInput)
                    }
                  }}
                />
                <small>{task.estimatedMinutes ? formatDuration(task.estimatedMinutes) : 'min'}</small>
              </div>
            ) : (
              <span>{task.estimatedMinutes ? formatDuration(task.estimatedMinutes) : '—'}</span>
            )}
          </div>

          <span className="jira-detail-label">Logged time</span>
          <div className="jira-detail-value">
            {editable ? (
              <div className="actions" style={{ gap: 6, flexWrap: 'nowrap' }}>
                <input
                  type="number"
                  min={0}
                  max={1000000}
                  placeholder="Minutes"
                  aria-label="Actual minutes"
                  style={{ minHeight: 28, fontSize: 12, width: 96 }}
                  value={actualInput}
                  onChange={event => setActualInput(event.target.value)}
                  onBlur={() => commitMinutes('actualMinutes', actualInput)}
                  onKeyDown={event => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      commitMinutes('actualMinutes', actualInput)
                    }
                  }}
                />
                <small>{task.actualMinutes ? formatDuration(task.actualMinutes) : 'min'}</small>
              </div>
            ) : (
              <span>{task.actualMinutes ? formatDuration(task.actualMinutes) : '—'}</span>
            )}
          </div>
        </div>
      </section>

      {(() => {
        const suggestedBranch = suggestGitBranch(task.issueType, task.issueKey, task.title, branchPrefix)
        const checkoutCommand = `git checkout -b ${suggestedBranch}`
        const prefixes: BranchPrefix[] =
          task.issueType === 'BUG'
            ? ['fix', 'bugfix', 'hotfix', 'feat']
            : ['feat', 'task', 'fix', 'chore']
        async function copyBranchText(text: string, mode: 'branch' | 'cmd') {
          try {
            await navigator.clipboard.writeText(text)
            setCopiedBranch(mode)
            action.setFeedback(mode === 'branch' ? 'Branch name copied.' : 'Git checkout command copied.', 'success')
            setTimeout(() => setCopiedBranch(prev => (prev === mode ? null : prev)), 2000)
          } catch {
            action.setFeedback('Unable to copy to clipboard.', 'error', true)
          }
        }
        return (
          <section className="card panel stack" style={{ gap: 10 }}>
            <div className="row">
              <div className="section-title">
                <GitBranch size={15} />
                <h3 style={{ margin: 0, fontSize: 13.5 }}>Development</h3>
              </div>
              <span className="pill" style={{ fontSize: 10.5 }}>Suggested branch</span>
            </div>
            <div className="chip-bar" style={{ gap: 5 }}>
              {prefixes.map(pref => (
                <button
                  key={pref}
                  type="button"
                  className={'filter-chip blue' + (branchPrefix === pref ? ' active' : '')}
                  style={{ minHeight: 22, padding: '2px 8px', fontSize: 11 }}
                  onClick={() => setBranchPrefix(pref)}
                >
                  {pref}/
                </button>
              ))}
            </div>
            <div className="actions" style={{ gap: 6, flexWrap: 'nowrap' }}>
              <input
                type="text"
                readOnly
                aria-label="Suggested git branch name"
                value={suggestedBranch}
                style={{
                  minHeight: 30,
                  fontSize: 11.5,
                  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                  background: 'var(--bg-subtle, #f8fafc)',
                }}
                onFocus={e => e.target.select()}
              />
              <button
                type="button"
                className="icon"
                title="Copy branch name"
                aria-label="Copy branch name"
                onClick={() => void copyBranchText(suggestedBranch, 'branch')}
              >
                {copiedBranch === 'branch' ? <Check size={14} color="var(--success, #16a34a)" /> : <Copy size={14} />}
              </button>
            </div>
            <button
              type="button"
              className="secondary"
              style={{ justifyContent: 'center', fontSize: 12 }}
              onClick={() => void copyBranchText(checkoutCommand, 'cmd')}
            >
              {copiedBranch === 'cmd' ? <Check size={13} color="var(--success, #16a34a)" /> : <Terminal size={13} />}
              {copiedBranch === 'cmd' ? 'Copied git checkout command' : 'Copy git checkout -b command'}
            </button>
          </section>
        )
      })()}

      {(editable && hasWorkspacePermission(data, 'MANAGE_WORKSPACE')) || task.canEdit ? (
        <section className="card panel stack" style={{ gap: 12 }}>
          {editable && hasWorkspacePermission(data, 'MANAGE_WORKSPACE') && (
            <form
              className="stack"
              style={{ gap: 8 }}
              onSubmit={event => {
                event.preventDefault()
                void action.run(() => saveTemplate('ISSUE', task.id, template), 'Issue template saved.').then(res => {
                  if (res) setTemplate('')
                })
              }}
            >
              <label>
                Save as template
                <div className="actions" style={{ gap: 6 }}>
                  <input
                    className="grow"
                    value={template}
                    onChange={event => setTemplate(event.target.value)}
                    required
                    placeholder="Template name…"
                  />
                  <button type="submit">Save</button>
                </div>
              </label>
            </form>
          )}

          {task.canEdit && (
            <div className="actions">
              {task.draft && !task.archivedAt && (
                <button type="button" className="danger" onClick={() => setConfirmMode('discard')}>
                  <Trash2 size={14} /> Discard draft
                </button>
              )}
              <button
                type="button"
                className={task.archivedAt ? 'secondary' : 'danger'}
                onClick={() => {
                  if (task.archivedAt) {
                    void action.run(() => archiveTask(task.id, false), 'Issue restored.')
                  } else {
                    setConfirmMode('archive')
                  }
                }}
              >
                {task.archivedAt ? <RotateCcw size={14} /> : <Archive size={14} />}
                {task.archivedAt ? 'Restore issue' : 'Archive issue'}
              </button>
            </div>
          )}
        </section>
      ) : null}

      {confirmMode === 'archive' && (
        <ConfirmDialog
          title="Archive issue"
          message={`Archive ${task.issueKey} “${task.title}” and its open subtasks? You can restore it later from Archive.`}
          confirmLabel="Archive"
          danger
          pending={action.pending}
          onCancel={() => setConfirmMode(null)}
          onConfirm={() => {
            setConfirmMode(null)
            void action.run(() => archiveTask(task.id, true), 'Issue archived.')
          }}
        />
      )}

      {confirmMode === 'discard' && (
        <ConfirmDialog
          title="Discard draft"
          message={`Permanently delete draft “${task.title}”? This cannot be undone.`}
          confirmLabel="Discard draft"
          danger
          pending={action.pending}
          onCancel={() => setConfirmMode(null)}
          onConfirm={async () => {
            setConfirmMode(null)
            if (await action.run(() => deleteDraft(task.id), 'Draft discarded.')) onDeleted()
          }}
        />
      )}

      {pendingTransition && (
        <TransitionDialog
          task={task}
          toStatus={pendingTransition.toStatus}
          transition={pendingTransition.transition}
          data={data}
          pending={action.pending}
          error={transitionError}
          onCancel={() => {
            setPendingTransition(null)
            setTransitionError('')
          }}
          onConfirm={async fields => {
            try {
              setTransitionError('')
              await updateTask(task.id, { version: task.version, ...fields })
              setPendingTransition(null)
              await action.run(async () => true, `Moved to ${pendingTransition.toStatus.name}.`)
            } catch (err) {
              setTransitionError(err instanceof Error ? err.message : 'Unable to transition issue.')
            }
          }}
        />
      )}
    </aside>
  )
}
