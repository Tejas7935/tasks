import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, BookOpen, CheckCircle2, ChevronRight, Circle, Clipboard, FolderKanban, GitBranch, Layers, Link2, Pencil, Plus, Unlink } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Avatar } from '../components/common/Avatar'
import { Feedback } from '../components/common/Feedback'
import { IssueTypeBadge, IssueTypeIcon } from '../components/common/IssueTypeBadge'
import { PriorityFlag } from '../components/common/PriorityFlag'
import { Editor, Markdown } from '../components/common/RichText'
import { StatusBadge } from '../components/common/StatusBadge'
import { CreateArticleDialog } from '../components/knowledge/CreateArticleDialog'
import { CreateTaskDialog } from '../components/tasks/CreateTaskDialog'
import { IssueDetailsSidebar } from '../components/tasks/IssueDetailsSidebar'
import { MonitoringAlertCard } from '../components/tasks/MonitoringAlertCard'
import { SelectField } from '../components/ui/SelectField'
import { issueTypeLabels } from '../constants/task'
import { ActivityPanel } from '../containers/discussion/ActivityPanel'
import { CommentsPanel } from '../containers/discussion/CommentsPanel'
import { WorklogsPanel } from '../containers/discussion/WorklogsPanel'
import { useAction } from '../hooks/useAction'
import { downloadUrl, upload } from '../services/attachments/attachments.api'
import { linkArticleTask, queryArticles } from '../services/knowledge/knowledge.api'
import { createTask, fetchTasks, getTask, updateTask } from '../services/tasks/tasks.api'
import { type IssueType, type TaskDetails } from '../types/tasks'
import { type Workspace } from '../types/workspace'
import { readableDate } from '../utils/format'
import { workspaceShareUrl } from '../utils/url'

export function IssueDetailPage({
  idOrKey,
  data,
  openTask,
  openProject,
  openArticle,
  onResolved,
  onBack,
}: {
  idOrKey: string
  data: Workspace
  openTask: (idOrKey: string) => void
  openProject: (id: string) => void
  openArticle?: (kbKey: string, articleKey: string) => void
  onResolved?: (task: TaskDetails) => void
  onBack: (task?: TaskDetails) => void
}) {
  const [tab, setTab] = useState<'Comments' | 'Worklogs' | 'Activity'>('Comments')
  const [childModalMode, setChildModalMode] = useState<'subtask' | 'epicChild' | null>(null)
  const [inlineChildTitle, setInlineChildTitle] = useState('')
  const [inlineChildType, setInlineChildType] = useState<IssueType>('STORY')
  const [linkExistingId, setLinkExistingId] = useState('')
  const [linkArticleId, setLinkArticleId] = useState('')
  const [createArticleOpen, setCreateArticleOpen] = useState(false)
  const [editingTitle, setEditingTitle] = useState(false)
  const [titleDraft, setTitleDraft] = useState('')
  const [editingDesc, setEditingDesc] = useState(false)
  const [descDraft, setDescDraft] = useState('')
  const action = useAction()

  const query = useQuery({ queryKey: ['task', idOrKey], queryFn: () => getTask(idOrKey) })
  const task = query.data

  const linkableQuery = useQuery({
    queryKey: ['epic-link-candidates', task?.projectId],
    queryFn: () => fetchTasks({ projectId: task!.projectId, scope: 'active', sort: 'newest' }, 0, 'table'),
    enabled: Boolean(task && task.issueType === 'EPIC' && task.canEdit && !task.archivedAt),
  })

  const articlesQuery = useQuery({
    queryKey: ['issue-linkable-articles'],
    queryFn: () => queryArticles({ limit: 50 }),
    enabled: Boolean(task && task.canEdit && !task.archivedAt),
  })

  useEffect(() => {
    if (!task) return
    onResolved?.(task)
  }, [task?.id, task?.issueKey])

  if (query.isPending) {
    return (
      <div className="issue-page">
        <div className="issue-page-topbar">
          <button type="button" className="secondary" onClick={() => onBack()}>
            <ArrowLeft size={14} /> Back
          </button>
        </div>
        <div className="card panel">
          <p className="muted">Loading issue {idOrKey}…</p>
        </div>
      </div>
    )
  }

  if (query.error || !task) {
    return (
      <div className="issue-page">
        <div className="issue-page-topbar">
          <button type="button" className="secondary" onClick={() => onBack()}>
            <ArrowLeft size={14} /> Back
          </button>
        </div>
        <div className="card panel">
          <Feedback value={query.error?.message ?? 'Issue not found.'} />
        </div>
      </div>
    )
  }

  const editable = task.canEdit && !task.archivedAt
  const subtasksTotal = task.subtasks.length
  const subtasksDone = task.subtasks.filter(s => s.status.isComplete).length
  const subtaskPct = subtasksTotal > 0 ? Math.round((subtasksDone / subtasksTotal) * 100) : 0

  const epicTotal = task.epicChildren.length
  const epicDone = task.epicChildren.filter(s => s.status.isComplete).length
  const epicPct = epicTotal > 0 ? Math.round((epicDone / epicTotal) * 100) : 0

  async function saveTitle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!task) return
    const next = titleDraft.trim()
    if (!next || next === task.title) {
      setEditingTitle(false)
      return
    }
    const ok = await action.run(
      () => updateTask(task.id, { version: task.version, title: next }),
      'Summary updated.',
    )
    if (ok) setEditingTitle(false)
  }

  async function saveDescription(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!task) return
    if (descDraft === task.description) {
      setEditingDesc(false)
      return
    }
    const ok = await action.run(
      () => updateTask(task.id, { version: task.version, description: descDraft }),
      'Description saved.',
    )
    if (ok) setEditingDesc(false)
  }

  async function addQuickSubtask() {
    const trimmed = inlineChildTitle.trim()
    if (!trimmed || !task) return
    const res = await action.run(
      () => createTask({ title: trimmed, parentId: task.id, issueType: 'SUBTASK', projectId: task.projectId, draft: task.draft }),
      'Subtask created.',
    )
    if (res) setInlineChildTitle('')
  }

  async function addQuickEpicChild() {
    const trimmed = inlineChildTitle.trim()
    if (!trimmed || !task) return
    const res = await action.run(
      () => createTask({ title: trimmed, epicId: task.id, issueType: inlineChildType, projectId: task.projectId, draft: task.draft }),
      `${issueTypeLabels[inlineChildType]} added to Epic.`,
    )
    if (res) setInlineChildTitle('')
  }

  const ancestorEpic = task.parent ? task.parent.epic : task.epic
  const linkableCandidates = (linkableQuery.data?.items ?? [])
    .filter(
      item =>
        item.id !== task.id &&
        item.issueType !== 'EPIC' &&
        item.issueType !== 'SUBTASK' &&
        item.epicId !== task.id,
    )
    .map(item => ({
      value: item.id,
      label: `${item.issueKey} · ${item.title}`,
      sublabel: `${issueTypeLabels[item.issueType]} · ${item.status.name}`,
      color: item.status.color,
    }))

  const shareUrl = workspaceShareUrl(data.workspace, `/browse/${encodeURIComponent(task.issueKey)}`)

  return (
    <div className="issue-page">
      <div className="issue-page-topbar">
        <div className="actions" style={{ gap: 10, minWidth: 0, flex: 1 }}>
          <button type="button" className="secondary" onClick={() => onBack(task)}>
            <ArrowLeft size={14} /> Back
          </button>

          <nav className="drawer-breadcrumb" aria-label="Issue hierarchy">
            <button
              type="button"
              className="drawer-crumb-btn"
              onClick={() => openProject(task.projectId)}
              title={`Open project ${task.project.name}`}
            >
              <span
                className="nav-entity-tile"
                style={{
                  width: 19,
                  height: 19,
                  color: task.project.color,
                  background: `color-mix(in srgb, ${task.project.color} 14%, white)`,
                  borderColor: `color-mix(in srgb, ${task.project.color} 28%, white)`,
                }}
              >
                <FolderKanban size={11} color={task.project.color} />
              </span>
              <span className="issue-key-chip" style={{ fontSize: 10 }}>{task.project.key}</span>
              <span>{task.project.name}</span>
            </button>
            {ancestorEpic && (
              <>
                <ChevronRight size={13} color="var(--ink-3)" />
                <button
                  type="button"
                  className="drawer-crumb-btn"
                  onClick={() => openTask(ancestorEpic.issueKey)}
                  title={`Open parent Epic ${ancestorEpic.issueKey}`}
                >
                  <IssueTypeIcon type="EPIC" size={13} />
                  <span>{ancestorEpic.issueKey}</span>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{ancestorEpic.title}</span>
                </button>
              </>
            )}
            {task.parent && (
              <>
                <ChevronRight size={13} color="var(--ink-3)" />
                <button
                  type="button"
                  className="drawer-crumb-btn"
                  onClick={() => openTask(task.parent!.issueKey)}
                  title={`Open parent ${task.parent.issueKey}`}
                >
                  <IssueTypeIcon type={task.parent.issueType} size={13} />
                  <span>{task.parent.issueKey}</span>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{task.parent.title}</span>
                </button>
              </>
            )}
            <ChevronRight size={13} color="var(--ink-3)" />
            <span className="drawer-crumb-current">
              <IssueTypeIcon type={task.issueType} size={13} />
              <span>{task.issueKey}</span>
            </span>
          </nav>
        </div>

        <div className="actions nowrap">
          <button
            type="button"
            className="secondary"
            aria-label="Copy issue link"
            title={`Copy shareable link (${shareUrl})`}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(shareUrl)
                action.setFeedback('Issue link copied.', 'success')
              } catch {
                action.setFeedback('Unable to copy link.', 'error', true)
              }
            }}
          >
            <Clipboard size={14} /> Copy link
          </button>
        </div>
      </div>

      <Feedback value={action.feedback} />

      <div className="issue-page-grid">
        <div className="issue-page-left stack">
          <section className="card panel stack" style={{ gap: 14 }}>
            <div className="row" style={{ gap: 8 }}>
              <div className="actions" style={{ gap: 8 }}>
                <IssueTypeBadge type={task.issueType} />
                <span className="issue-key-chip">{task.issueKey}</span>
                <StatusBadge status={task.status} />
                {task.draft && <span className="pill">Draft</span>}
                {task.archivedAt && <span className="pill">Archived</span>}
              </div>
              <PriorityFlag priority={task.priority} />
            </div>

            {editingTitle && editable ? (
              <form className="stack" style={{ gap: 8 }} onSubmit={saveTitle}>
                <input
                  type="text"
                  autoFocus
                  required
                  maxLength={200}
                  value={titleDraft}
                  onChange={event => setTitleDraft(event.target.value)}
                  onKeyDown={event => {
                    if (event.key === 'Escape') setEditingTitle(false)
                  }}
                />
                <div className="actions">
                  <button type="submit" className="primary" disabled={action.pending || !titleDraft.trim()}>
                    Save summary
                  </button>
                  <button type="button" className="secondary" onClick={() => setEditingTitle(false)}>
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <div className="issue-title-row">
                <h1
                  className={'issue-page-title' + (editable ? ' editable' : '')}
                  onClick={() => {
                    if (!editable) return
                    setTitleDraft(task.title)
                    setEditingTitle(true)
                  }}
                  title={editable ? 'Click to edit summary' : undefined}
                >
                  {task.title}
                </h1>
                {editable && (
                  <button
                    type="button"
                    className="icon ghost"
                    aria-label="Edit summary"
                    title="Edit summary"
                    onClick={() => {
                      setTitleDraft(task.title)
                      setEditingTitle(true)
                    }}
                  >
                    <Pencil size={14} />
                  </button>
                )}
              </div>
            )}

            <div className="separated stack" style={{ gap: 10 }}>
              <div className="row">
                <h2>Description</h2>
                {editable && !editingDesc && (
                  <button
                    type="button"
                    className="ghost"
                    style={{ minHeight: 26, padding: '0 8px', fontSize: 12 }}
                    onClick={() => {
                      setDescDraft(task.description)
                      setEditingDesc(true)
                    }}
                  >
                    <Pencil size={12} /> Edit
                  </button>
                )}
              </div>

              {editingDesc && editable ? (
                <form className="stack" style={{ gap: 10 }} onSubmit={saveDescription}>
                  <Editor
                    label=""
                    name="description"
                    placeholder="Add context, acceptance criteria… Type @ to mention, drag/paste files"
                    value={descDraft}
                    set={setDescDraft}
                    maxLength={30000}
                    mentionUsers={data.users.filter(user => user.id !== data.actor.id)}
                    onAttachFiles={async (attached, insertMarkdown) => {
                      for (const file of attached) {
                        const uploaded = await action.run(() => upload(task.id, file, () => {}), `Attached ${file.name}.`)
                        if (uploaded) {
                          const isImage = uploaded.mimeType.startsWith('image/')
                          const href = downloadUrl(task.id, uploaded.id, isImage)
                          insertMarkdown(isImage ? `![${uploaded.fileName}](${href})` : `[${uploaded.fileName}](${href})`)
                        }
                      }
                    }}
                  />
                  <div className="actions">
                    <button type="submit" className="primary" disabled={action.pending}>
                      Save description
                    </button>
                    <button type="button" className="secondary" onClick={() => setEditingDesc(false)}>
                      Cancel
                    </button>
                  </div>
                </form>
              ) : task.description ? (
                <div
                  className={editable ? 'issue-desc-box editable' : 'issue-desc-box'}
                  onClick={() => {
                    if (!editable) return
                    setDescDraft(task.description)
                    setEditingDesc(true)
                  }}
                  title={editable ? 'Click to edit description' : undefined}
                >
                  <Markdown value={task.description} />
                </div>
              ) : editable ? (
                <button
                  type="button"
                  className="issue-desc-placeholder"
                  onClick={() => {
                    setDescDraft('')
                    setEditingDesc(true)
                  }}
                >
                  Add a description, acceptance criteria, or notes…
                </button>
              ) : (
                <p className="muted">No description provided.</p>
              )}
            </div>
          </section>

          {!!task.monitoringAlerts?.length && (
            <MonitoringAlertCard
              taskId={task.id}
              alerts={task.monitoringAlerts}
              canTransition={Boolean(task.canEdit || task.canTransition) && !task.archivedAt}
              action={action}
            />
          )}

          {task.issueType === 'EPIC' && (
            <section className="card panel stack">
              <div className="row">
                <div className="section-title">
                  <Layers size={15} color="var(--accent)" />
                  <h2>Child issues ({epicDone}/{epicTotal})</h2>
                </div>
                {editable && (
                  <button type="button" onClick={() => setChildModalMode('epicChild')}>
                    <Plus size={14} /> Create child issue
                  </button>
                )}
              </div>
              {epicTotal > 0 && (
                <div className="subtask-progress">
                  <div className="subtask-progress-track">
                    <div className="subtask-progress-fill" style={{ width: `${epicPct}%` }} />
                  </div>
                  <small>{epicPct}%</small>
                </div>
              )}
              {task.epicChildren.length > 0 && (
                <div className="issue-linked-list">
                  {task.epicChildren.map(item => (
                    <div className="issue-linked-row" key={item.id}>
                      <div className="actions grow" style={{ minWidth: 0 }}>
                        <IssueTypeIcon type={item.issueType} size={14} />
                        <span className="issue-key-chip">{item.issueKey}</span>
                        <button
                          type="button"
                          className={'task-name' + (item.status.isComplete ? ' done' : '')}
                          onClick={() => openTask(item.issueKey)}
                        >
                          {item.title}
                        </button>
                      </div>
                      <div className="actions nowrap">
                        {item.dueDate && <small>{readableDate(item.dueDate)}</small>}
                        {item.assignee && <Avatar name={item.assignee.name} size={20} />}
                        <StatusBadge status={item.status} />
                        {editable && (
                          <button
                            type="button"
                            className="icon"
                            title="Unlink from Epic"
                            aria-label={'Unlink ' + item.issueKey}
                            onClick={async () => {
                              const current = await getTask(item.id)
                              void action.run(
                                () => updateTask(item.id, { version: current.version, epicId: null }),
                                `${item.issueKey} unlinked from Epic.`,
                              )
                            }}
                          >
                            <Unlink size={13} />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {!task.epicChildren.length && <p className="muted">No Stories, Tasks, or Bugs linked to this Epic yet.</p>}
              {editable && (
                <>
                  <div className="actions">
                    <div style={{ width: 112 }}>
                      <SelectField
                        ariaLabel="Child issue type"
                        value={inlineChildType}
                        variant="inline"
                        options={[
                          { value: 'STORY', label: 'Story' },
                          { value: 'TASK', label: 'Task' },
                          { value: 'BUG', label: 'Bug' },
                        ]}
                        onChange={next => setInlineChildType(next as IssueType)}
                      />
                    </div>
                    <input
                      className="grow"
                      type="text"
                      placeholder={`Quick add a ${issueTypeLabels[inlineChildType].toLowerCase()} to this Epic…`}
                      value={inlineChildTitle}
                      disabled={action.pending}
                      onChange={event => setInlineChildTitle(event.target.value)}
                      onKeyDown={event => {
                        if (event.key === 'Enter') {
                          event.preventDefault()
                          void addQuickEpicChild()
                        }
                      }}
                    />
                    {inlineChildTitle.trim() && (
                      <button type="button" className="secondary" disabled={action.pending} onClick={() => void addQuickEpicChild()}>
                        Add
                      </button>
                    )}
                  </div>
                  {linkableCandidates.length > 0 && (
                    <div className="row">
                      <div className="grow">
                        <SelectField
                          searchable
                          placeholder="Link existing Story, Task, or Bug…"
                          searchPlaceholder="Search by key or title…"
                          options={linkableCandidates}
                          value={linkExistingId}
                          onChange={setLinkExistingId}
                        />
                      </div>
                      <button
                        type="button"
                        disabled={!linkExistingId || action.pending}
                        onClick={async () => {
                          const target = await getTask(linkExistingId)
                          if (await action.run(() => updateTask(target.id, { version: target.version, epicId: task.id }), `Linked ${target.issueKey} to Epic.`)) {
                            setLinkExistingId('')
                          }
                        }}
                      >
                        <Link2 size={14} /> Link issue
                      </button>
                    </div>
                  )}
                </>
              )}
            </section>
          )}

          {(task.issueType === 'STORY' || task.issueType === 'TASK' || task.issueType === 'BUG') && (
            <section className="card panel stack">
              <div className="row">
                <div className="section-title">
                  <GitBranch size={15} color="var(--accent)" />
                  <h2>Subtasks ({subtasksDone}/{subtasksTotal})</h2>
                </div>
                {editable && (
                  <button type="button" onClick={() => setChildModalMode('subtask')}>
                    <Plus size={14} /> Full subtask
                  </button>
                )}
              </div>
              {subtasksTotal > 0 && (
                <div className="subtask-progress">
                  <div className="subtask-progress-track">
                    <div className="subtask-progress-fill" style={{ width: `${subtaskPct}%` }} />
                  </div>
                  <small>{subtaskPct}%</small>
                </div>
              )}
              {task.subtasks.length > 0 && (
                <div className="issue-linked-list">
                  {task.subtasks.map(item => (
                    <div className="issue-linked-row" key={item.id}>
                      <div className="actions grow" style={{ minWidth: 0 }}>
                        {item.status.isComplete ? (
                          <CheckCircle2 size={15} color="var(--green-700)" />
                        ) : (
                          <Circle size={15} color="var(--ink-3)" />
                        )}
                        <span className="issue-key-chip">{item.issueKey}</span>
                        <button
                          type="button"
                          className={'task-name' + (item.status.isComplete ? ' done' : '')}
                          onClick={() => openTask(item.issueKey)}
                        >
                          {item.title}
                        </button>
                      </div>
                      <div className="actions nowrap">
                        {item.dueDate && <small>{readableDate(item.dueDate)}</small>}
                        {item.assignee && <Avatar name={item.assignee.name} size={20} />}
                        <StatusBadge status={item.status} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {!task.subtasks.length && <p className="muted">No subtasks yet.</p>}
              {editable && (
                <div className="actions">
                  <input
                    className="grow"
                    type="text"
                    placeholder="Quick add a subtask…"
                    value={inlineChildTitle}
                    disabled={action.pending}
                    onChange={event => setInlineChildTitle(event.target.value)}
                    onKeyDown={event => {
                      if (event.key === 'Enter') {
                        event.preventDefault()
                        void addQuickSubtask()
                      }
                    }}
                  />
                  {inlineChildTitle.trim() && (
                    <button type="button" className="secondary" disabled={action.pending} onClick={() => void addQuickSubtask()}>
                      Add
                    </button>
                  )}
                </div>
              )}
            </section>
          )}

          <section className="card panel stack">
            <div className="row">
              <div className="section-title">
                <BookOpen size={15} color="var(--accent)" />
                <h2>Knowledge Articles ({task.linkedArticles?.length ?? 0})</h2>
              </div>
              {editable && (data.knowledgeBases?.length ?? 0) > 0 && (
                <button type="button" onClick={() => setCreateArticleOpen(true)}>
                  <Plus size={14} /> Write article
                </button>
              )}
            </div>

            {task.linkedArticles?.length ? (
              <div className="issue-linked-list">
                {task.linkedArticles.map(({ article: art }) => (
                  <div className="issue-linked-row" key={art.id}>
                    <div className="actions grow" style={{ minWidth: 0 }}>
                      <span className="issue-key-chip">{art.articleKey}</span>
                      <button
                        type="button"
                        className="task-name"
                        onClick={() => openArticle?.(art.knowledgeBase.key, art.articleKey)}
                      >
                        {art.title}
                      </button>
                      <span className="pill">
                        <span className="pill-dot" style={{ background: art.knowledgeBase.color }} />
                        {art.knowledgeBase.name}
                      </span>
                      {art.draft && <span className="pill">Draft</span>}
                    </div>
                    {editable && (
                      <button
                        type="button"
                        className="icon"
                        aria-label={'Unlink ' + art.articleKey}
                        onClick={() =>
                          void action.run(
                            () => linkArticleTask(art.id, task.id, false),
                            `Unlinked ${art.articleKey}.`,
                          )
                        }
                      >
                        <Unlink size={13} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="muted">No Knowledge Articles linked to this issue yet.</p>
            )}

            {editable && (
              <div className="row">
                <div className="grow">
                  <SelectField
                    searchable
                    placeholder="Link existing Knowledge Article…"
                    searchPlaceholder="Search articles by key or title…"
                    options={(articlesQuery.data?.items ?? [])
                      .filter(a => !task.linkedArticles?.some(la => la.article.id === a.id))
                      .map(a => ({
                        value: a.id,
                        label: `${a.articleKey} · ${a.title}`,
                        sublabel: a.knowledgeBase?.name,
                        color: a.knowledgeBase?.color,
                      }))}
                    value={linkArticleId}
                    onChange={setLinkArticleId}
                  />
                </div>
                <button
                  type="button"
                  disabled={!linkArticleId || action.pending}
                  onClick={async () => {
                    if (await action.run(() => linkArticleTask(linkArticleId, task.id, true), 'Article linked.')) {
                      setLinkArticleId('')
                    }
                  }}
                >
                  <Link2 size={14} /> Link article
                </button>
              </div>
            )}
          </section>

          <section className="card issue-activity-card">
            <div className="issue-activity-head">
              <h2>Activity</h2>
              <div className="drawer-tabs" role="tablist" aria-label="Comments, worklogs, and activity">
                {(['Comments', 'Worklogs', 'Activity'] as const).map(name => (
                  <button
                    key={name}
                    type="button"
                    role="tab"
                    aria-pressed={tab === name}
                    aria-selected={tab === name}
                    onClick={() => setTab(name)}
                  >
                    {name}
                    {name === 'Comments'
                      ? ` (${task._count.comments})`
                      : name === 'Worklogs'
                        ? ` (${task.worklogs?.length ?? 0})`
                        : ''}
                  </button>
                ))}
              </div>
            </div>
            <div className="issue-activity-body">
              {tab === 'Comments' && <CommentsPanel task={task} data={data} />}
              {tab === 'Worklogs' && <WorklogsPanel task={task} data={data} />}
              {tab === 'Activity' && <ActivityPanel id={task.id} data={data} />}
            </div>
          </section>
        </div>

        <IssueDetailsSidebar
          task={task}
          data={data}
          action={action}
          openTask={openTask}
          openProject={openProject}
          onDeleted={() => onBack(task)}
        />
      </div>

      {childModalMode && (
        <CreateTaskDialog
          data={data}
          projectId={task.projectId}
          parentId={childModalMode === 'subtask' ? task.id : undefined}
          epicId={childModalMode === 'epicChild' ? task.id : undefined}
          initialIssueType={childModalMode === 'epicChild' ? 'STORY' : 'SUBTASK'}
          draft={task.draft}
          onCreated={() => action.setFeedback(childModalMode === 'subtask' ? 'Subtask created.' : 'Child issue added.', 'success')}
          close={() => setChildModalMode(null)}
        />
      )}

      {createArticleOpen && (data.knowledgeBases?.length ?? 0) > 0 && (
        <CreateArticleDialog
          knowledgeBases={data.knowledgeBases ?? []}
          linkedTaskId={task.id}
          close={() => setCreateArticleOpen(false)}
          onCreated={(kbKey, articleKey) => openArticle?.(kbKey, articleKey)}
        />
      )}
    </div>
  )
}
