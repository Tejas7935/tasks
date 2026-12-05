import { useQuery } from '@tanstack/react-query'
import { Flag, Paperclip, UploadCloud, X } from 'lucide-react'
import { useRef, useState, type FormEvent } from 'react'
import { issueTypeLabels, priorities, topLevelIssueTypes } from '../../constants/task'
import { useAction } from '../../hooks/useAction'
import { upload } from '../../services/attachments/attachments.api'
import { createTask, fetchTasks, getTags } from '../../services/tasks/tasks.api'
import { type IssueType, type Priority } from '../../types/tasks'
import type { Workspace } from '../../types/workspace'
import { titleCase } from '../../utils/format'
import { hasProjectPermission } from '../../utils/permissions'
import { getDefaultStatusForProject, getProjectStatuses } from '../../utils/workflow'
import { Dialog } from '../common/Dialog'
import { Feedback } from '../common/Feedback'
import { IssueTypeBadge, IssueTypeIcon } from '../common/IssueTypeBadge'
import { DatePicker } from '../ui/DatePicker'
import { MultiSelectField } from '../ui/MultiSelectField'
import { SelectField } from '../ui/SelectField'

const PRIORITY_COLORS: Record<Priority, string> = {
  LOW: 'var(--ink-3)',
  MEDIUM: 'var(--blue)',
  HIGH: 'var(--warning)',
  CRITICAL: 'var(--error)',
}

export function CreateTaskDialog({
  data,
  projectId: initialProjectId,
  parentId,
  epicId: initialEpicId,
  sprintId: initialSprintId,
  releaseId: initialReleaseId,
  initialIssueType,
  initialStatusId,
  draft = false,
  onOpenDrafts,
  onCreated,
  close,
}: {
  data: Workspace
  projectId?: string
  parentId?: string
  epicId?: string
  sprintId?: string
  releaseId?: string
  initialIssueType?: IssueType
  initialStatusId?: string
  draft?: boolean
  onOpenDrafts?: () => void
  onCreated: () => void
  close: () => void
}) {
  const action = useAction()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const availableProjects = data.projects.filter(
    project => !project.archivedAt && hasProjectPermission(data, project, 'CREATE_ISSUES'),
  )

  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    initialProjectId ?? availableProjects[0]?.id ?? '',
  )
  const [linkedProjectIds, setLinkedProjectIds] = useState<string[]>([])
  const [issueType, setIssueType] = useState<IssueType>(
    parentId ? 'SUBTASK' : (initialIssueType ?? 'TASK'),
  )
  const [epicId, setEpicId] = useState<string>(initialEpicId ?? '')
  const [sprintId, setSprintId] = useState<string>(initialSprintId ?? '')
  const [releaseId, setReleaseId] = useState<string>(initialReleaseId ?? '')
  const validStatuses = getProjectStatuses(data, selectedProjectId, issueType)
  const [statusId, setStatusId] = useState<string>(() => {
    const preferred = initialStatusId ?? getDefaultStatusForProject(data, selectedProjectId, issueType)
    return validStatuses.some(s => s.id === preferred) ? preferred : (validStatuses[0]?.id ?? preferred)
  })
  const [assigneeId, setAssigneeId] = useState<string>(data.actor.id)
  const [teamId, setTeamId] = useState<string>('')
  const [priority, setPriority] = useState<Priority>('MEDIUM')
  const [startDate, setStartDate] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [queuedFiles, setQueuedFiles] = useState<File[]>([])
  const [dropping, setDropping] = useState(false)

  const tagsQuery = useQuery({ queryKey: ['workspace-tags'], queryFn: getTags })
  const epicsQuery = useQuery({
    queryKey: ['project-epics', selectedProjectId],
    queryFn: () => fetchTasks({ projectId: selectedProjectId || undefined, issueType: 'EPIC', scope: 'active', sort: 'newest' }, 0, 'table'),
    enabled: !parentId && issueType !== 'EPIC',
  })

  const draftsCount = data.counts?.drafts ?? 0

  function switchIssueType(nextType: IssueType) {
    setIssueType(nextType)
    if (nextType === 'EPIC') setEpicId('')
    const nextStatuses = getProjectStatuses(data, selectedProjectId, nextType)
    if (!nextStatuses.some(s => s.id === statusId) && nextStatuses[0]) {
      setStatusId(nextStatuses[0].id)
    }
  }

  function queueFiles(files: FileList | null) {
    if (!files?.length) return
    const next = Array.from(files).filter(f => f.size > 0 && f.size <= 20 * 1024 * 1024)
    setQueuedFiles(prev => [...prev, ...next])
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const submitterValue = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value')
    const saveAsDraft = draft || submitterValue === 'draft'
    const est = String(fields.get('estimatedMinutes') ?? '').trim()
    const act = String(fields.get('actualMinutes') ?? '').trim()
    const tagsRaw = String(fields.get('tags') ?? '')

    const created = await action.run(async () => {
      const res = await createTask({
        title: String(fields.get('title') ?? '').trim(),
        description: String(fields.get('description') ?? ''),
        projectId: selectedProjectId || undefined,
        linkedProjectIds: !parentId ? linkedProjectIds : undefined,
        issueType,
        epicId: !parentId && issueType !== 'EPIC' ? (epicId || undefined) : undefined,
        sprintId: !parentId && issueType !== 'EPIC' ? (sprintId || null) : null,
        releaseId: !parentId && issueType !== 'EPIC' ? (releaseId || null) : null,
        parentId,
        statusId,
        priority,
        assigneeId: assigneeId || null,
        teamId: teamId || null,
        dueDate: dueDate || null,
        startDate: startDate || null,
        tags: tagsRaw ? tagsRaw.split(',').map(t => t.trim()).filter(Boolean) : [],
        estimatedMinutes: est ? Number(est) : null,
        actualMinutes: act ? Number(act) : null,
        draft: saveAsDraft,
      })
      for (const file of queuedFiles) {
        await upload(res.id, file, () => {})
      }
      return res
    }, saveAsDraft ? 'Draft saved.' : `${issueTypeLabels[issueType]} created.`)

    if (created) {
      close()
      onCreated()
    }
  }

  const userOptions = data.users.map(user => ({
    value: user.id,
    label: user.name,
    sublabel: user.email,
    avatarName: user.name,
  }))

  const selectedProject = availableProjects.find(p => p.id === selectedProjectId)
  const projectSprints = selectedProject?.sprints ?? []
  const projectReleases = selectedProject?.releases ?? []

  const epicOptions = (epicsQuery.data?.items ?? []).map(ep => ({
    value: ep.id,
    label: `${ep.issueKey} · ${ep.title}`,
    color: ep.status.color,
  }))

  return (
    <Dialog
      title={parentId ? 'Create Subtask' : draft ? 'New draft issue' : 'Create Issue'}
      close={close}
      wide
      headerActions={
        !parentId && draftsCount > 0 && onOpenDrafts ? (
          <button
            type="button"
            className="drafts-header-link"
            onClick={() => {
              close()
              onOpenDrafts()
            }}
          >
            {draftsCount} {draftsCount === 1 ? 'draft' : 'drafts'}
          </button>
        ) : undefined
      }
    >
      <form className="stack" method="post" onSubmit={submit}>
        <div className="create-columns">
          <div className="create-column">
            {!parentId && (
              <div className="stack" style={{ gap: 6 }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-2)' }}>Issue type *</span>
                <div className="issue-type-pills" role="radiogroup" aria-label="Issue type">
                  {topLevelIssueTypes.map(type => (
                    <button
                      key={type}
                      type="button"
                      role="radio"
                      aria-checked={issueType === type}
                      className={'issue-type-btn' + (issueType === type ? ' active' : '')}
                      onClick={() => switchIssueType(type)}
                    >
                      <IssueTypeIcon type={type} size={14} />
                      {issueTypeLabels[type]}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {parentId && (
              <div className="actions">
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-2)' }}>Type:</span>
                <IssueTypeBadge type="SUBTASK" />
              </div>
            )}

            <label>
              Summary *
              <input name="title" autoFocus required maxLength={200} placeholder={`Summarize this ${issueTypeLabels[issueType].toLowerCase()}…`} />
            </label>

            <label>
              Description
              <textarea name="description" rows={4} maxLength={30000} placeholder="Add context, steps to reproduce, or acceptance criteria…" />
            </label>

            {!parentId && (
              <div className="task-field">
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-2)' }}>Project *</span>
                <SelectField
                  ariaLabel="Project"
                  searchable
                  placeholder="Select project…"
                  searchPlaceholder="Search projects…"
                  options={availableProjects.map(project => ({
                    value: project.id,
                    label: `${project.name} (${project.key})`,
                    color: project.color,
                  }))}
                  value={selectedProjectId}
                  onChange={next => {
                    setSelectedProjectId(next)
                    setLinkedProjectIds(prev => prev.filter(id => id !== next))
                    setEpicId('')
                    setSprintId('')
                    setReleaseId('')
                    const nextStatuses = getProjectStatuses(data, next, issueType)
                    if (!nextStatuses.some(s => s.id === statusId)) {
                      setStatusId(getDefaultStatusForProject(data, next, issueType))
                    }
                  }}
                />
              </div>
            )}

            {!parentId && (
              <div className="task-field">
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-2)' }}>Linked projects (optional)</span>
                <MultiSelectField
                  ariaLabel="Linked projects"
                  placeholder="Link additional projects…"
                  searchPlaceholder="Search projects…"
                  options={data.projects
                    .filter(p => !p.archivedAt && p.id !== selectedProjectId)
                    .map(p => ({ value: p.id, label: `${p.name} (${p.key})`, color: p.color }))}
                  value={linkedProjectIds}
                  onChange={setLinkedProjectIds}
                />
              </div>
            )}

            {!parentId && issueType !== 'EPIC' && (
              <>
                <div className="task-field">
                  <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-2)' }}>Parent Epic (optional)</span>
                  <SelectField
                    ariaLabel="Parent Epic"
                    searchable
                    clearable
                    clearLabel="No Epic"
                    placeholder="Link to an Epic…"
                    searchPlaceholder="Search Epics…"
                    options={epicOptions}
                    value={epicId}
                    onChange={setEpicId}
                  />
                </div>
                {(projectSprints.length > 0 || projectReleases.length > 0) && (
                  <div className="form-grid">
                    <div className="task-field">
                      <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-2)' }}>Sprint</span>
                      <SelectField
                        ariaLabel="Sprint"
                        clearable
                        clearLabel="Backlog"
                        placeholder="Backlog"
                        options={projectSprints.map(s => ({
                          value: s.id,
                          label: s.state === 'ACTIVE' ? `${s.name} (Active)` : s.name,
                        }))}
                        value={sprintId}
                        onChange={setSprintId}
                      />
                    </div>
                    <div className="task-field">
                      <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-2)' }}>Fix version / Release</span>
                      <SelectField
                        ariaLabel="Release"
                        clearable
                        clearLabel="None"
                        placeholder="Unreleased"
                        options={projectReleases.map(r => ({ value: r.id, label: r.name }))}
                        value={releaseId}
                        onChange={setReleaseId}
                      />
                    </div>
                  </div>
                )}
              </>
            )}

            <div className="form-grid">
              <div className="task-field">
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-2)' }}>Assignee</span>
                <SelectField
                  searchable
                  clearable
                  clearLabel="Unassigned"
                  placeholder="Unassigned"
                  searchPlaceholder="Search teammate…"
                  options={userOptions}
                  value={assigneeId}
                  onChange={setAssigneeId}
                />
              </div>
              {(data.teams?.length ?? 0) > 0 && (
                <div className="task-field">
                  <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-2)' }}>Team</span>
                  <SelectField
                    ariaLabel="Team"
                    searchable
                    clearable
                    clearLabel="No team"
                    placeholder="No team"
                    searchPlaceholder="Search team…"
                    options={(data.teams ?? []).map(t => ({
                      value: t.id,
                      label: `${t.name} (${t.key})`,
                      color: t.color,
                    }))}
                    value={teamId}
                    onChange={setTeamId}
                  />
                </div>
              )}
            </div>
          </div>

          <div className="create-column">
            <div className="task-field">
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-2)' }}>Status</span>
              <SelectField
                options={validStatuses.map(s => ({ value: s.id, label: s.name, color: s.color }))}
                value={statusId}
                onChange={setStatusId}
              />
            </div>

            <div className="stack" style={{ gap: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-2)' }}>Priority</span>
              <div className="priority-group" role="radiogroup" aria-label="Priority">
                {priorities.map(p => (
                  <button
                    key={p}
                    type="button"
                    role="radio"
                    aria-checked={priority === p}
                    className={'priority-btn ' + p.toLowerCase() + (priority === p ? ' active' : '')}
                    onClick={() => setPriority(p)}
                  >
                    <Flag size={11} color={PRIORITY_COLORS[p]} />
                    {titleCase(p)}
                  </button>
                ))}
              </div>
            </div>

            <div className="form-grid">
              <div className="task-field">
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-2)' }}>Start date</span>
                <DatePicker value={startDate} onChange={setStartDate} placeholder="Start date" />
              </div>
              <div className="task-field">
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-2)' }}>Due date</span>
                <DatePicker value={dueDate} onChange={setDueDate} placeholder="Due date" />
              </div>
            </div>

            <label>
              Tags
              <input name="tags" list="create-task-tags" placeholder="e.g. frontend, release" />
              <datalist id="create-task-tags">
                {(tagsQuery.data?.items ?? []).map(tag => <option key={tag} value={tag} />)}
              </datalist>
            </label>

            <div className="form-grid">
              <label>Est. minutes<input name="estimatedMinutes" type="number" min="0" max="1000000" placeholder="60" /></label>
              <label>Actual minutes<input name="actualMinutes" type="number" min="0" max="1000000" placeholder="0" /></label>
            </div>

            <div className="stack" style={{ gap: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-2)' }}>Attachments</span>
              <div
                className={'upload-area' + (dropping ? ' dropping' : '')}
                style={{ padding: 10 }}
                onDragOver={event => {
                  event.preventDefault()
                  setDropping(true)
                }}
                onDragLeave={() => setDropping(false)}
                onDrop={event => {
                  event.preventDefault()
                  setDropping(false)
                  queueFiles(event.dataTransfer.files)
                }}
                onClick={() => fileInputRef.current?.click()}
              >
                <div className="actions">
                  <UploadCloud size={15} />
                  <span>Drop files here or click to attach</span>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  hidden
                  onChange={event => {
                    queueFiles(event.target.files)
                    event.target.value = ''
                  }}
                />
              </div>
              {queuedFiles.map((file, idx) => (
                <div className="row item" style={{ padding: '5px 8px' }} key={file.name + '-' + idx}>
                  <div className="actions grow" style={{ minWidth: 0 }}>
                    <Paperclip size={13} />
                    <span style={{ fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{file.name}</span>
                  </div>
                  <button
                    type="button"
                    className="icon ghost"
                    style={{ width: 22, minWidth: 22, height: 22, minHeight: 22 }}
                    aria-label={'Remove ' + file.name}
                    onClick={() => setQueuedFiles(prev => prev.filter((_, i) => i !== idx))}
                  >
                    <X size={12} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>

        <Feedback value={action.feedback} />

        <div className="modal-footer">
          <button type="button" onClick={close} disabled={action.pending}>Cancel</button>
          {!parentId && !draft && (
            <button type="submit" value="draft" disabled={action.pending}>
              Save as Draft
            </button>
          )}
          <button type="submit" className="primary" disabled={action.pending || (!parentId && !selectedProjectId)}>
            {draft ? 'Save draft' : parentId ? 'Add subtask' : `Create ${issueTypeLabels[issueType]}`}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
