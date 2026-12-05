import { useQuery } from '@tanstack/react-query'
import {
  Activity,
  BarChart3,
  BookOpen,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Download,
  Flag,
  FolderKanban,
  Link2,
  List as ListIcon,
  Plus,
  Rocket,
  RotateCcw,
  Search,
  SearchX,
  Settings2,
  SlidersHorizontal,
  Trash2,
  UploadCloud,
  Users,
  X,
} from 'lucide-react'
import { useState } from 'react'
import { AvatarStack } from '../../components/common/Avatar'
import { ConfirmDialog } from '../../components/common/ConfirmDialog'
import { Empty, Feedback } from '../../components/common/Feedback'
import { FilterDropdown } from '../../components/common/FilterDropdown'
import { IssueTypeIcon } from '../../components/common/IssueTypeBadge'
import { ListInsightsStrip } from '../../components/lists/ListInsightsStrip'
import { BoardColumnsDialog } from '../../components/lists/BoardColumnsDialog'
import { ListMembersDialog } from '../../components/lists/ListMembersDialog'
import { ListSettingsDialog } from '../../components/lists/ListSettingsDialog'
import { ProjectReleasesPanel } from '../../components/lists/ProjectReleasesPanel'
import { ProjectSprintsPanel } from '../../components/lists/ProjectSprintsPanel'
import { CreateFromAlertDialog } from '../../components/tasks/CreateFromAlertDialog'
import { CreateTaskDialog } from '../../components/tasks/CreateTaskDialog'
import { ImportTasksDialog } from '../../components/tasks/ImportTasksDialog'
import { TaskCalendar } from '../../components/tasks/TaskCalendar'
import { TaskFilterDialog } from '../../components/tasks/TaskFilterDialog'
import { TaskKanban } from '../../components/tasks/TaskKanban'
import { TaskTable } from '../../components/tasks/TaskTable'
import { TransitionDialog } from '../../components/tasks/TransitionDialog'
import { SelectField } from '../../components/ui/SelectField'
import { issueTypeLabels, issueTypes, priorities } from '../../constants/task'
import { useAction } from '../../hooks/useAction'
import { url } from '../../services/http/client'
import { moveProjectIssue, updateProject } from '../../services/lists/lists.api'
import { createTask, deleteDraft, fetchTasks, getTags, taskPageSize, updateTask, updateTasks } from '../../services/tasks/tasks.api'
import { type Filters, type IssueType, type Priority, type Task } from '../../types/tasks'
import { type Project, type Status, type SwimlaneMode, type WorkflowTransitionDef, type Workspace } from '../../types/workspace'
import { readableDate, titleCase, todayIn } from '../../utils/format'
import { hasProjectPermission, hasWorkspacePermission } from '../../utils/permissions'
import { findWorkflowTransition, getAllowedTargetStatuses, getProjectStatuses, resolveBoardColumns, transitionNeedsDialog } from '../../utils/workflow'
import { AddExistingTasksDialog } from '../lists/AddExistingTasksDialog'

export function TasksContainer({
  data,
  page,
  title,
  project,
  query,
  openTask,
  openProject,
  openKnowledgeBase,
  openDrafts,
}: {
  data: Workspace
  page: string
  title: string
  project?: Project
  query: string
  openTask: (id: string) => void
  openProject: (id: string) => void
  openKnowledgeBase?: (kbKey: string) => void
  openDrafts?: () => void
}) {
  const action = useAction()
  const activeSprint = project?.sprints?.find(s => s.state === 'ACTIVE')
  const [view, setView] = useState<'table' | 'board' | 'backlog' | 'releases' | 'calendar'>(project ? 'board' : 'table')
  const [offset, setOffset] = useState(0)
  const [filters, setFilters] = useState<Filters>({ sort: project ? 'manual' : 'newest' })
  const [selected, setSelected] = useState<string[]>([])
  const [option, setOption] = useState<'create' | 'fromAlert' | 'project' | 'members' | 'columns' | 'add' | 'filters' | 'import' | null>(null)
  const [createStatusId, setCreateStatusId] = useState<string | undefined>(undefined)
  const [createSprintId, setCreateSprintId] = useState<string | undefined>(undefined)
  const [swimlaneByScope, setSwimlaneByScope] = useState<Record<string, SwimlaneMode>>({})
  const [pendingTransition, setPendingTransition] = useState<{
    task: Task
    toStatus: Status
    transition?: WorkflowTransitionDef
  } | null>(null)
  const [transitionError, setTransitionError] = useState('')
  const isOwner = data.actor.role === 'OWNER'
  const canViewDashboard = hasWorkspacePermission(data, 'VIEW_DASHBOARD')
  const [showInsights, setShowInsights] = useState(Boolean(project) && canViewDashboard)
  const [confirmDiscard, setConfirmDiscard] = useState<Task | null>(null)

  const scope = project ? 'active' : ['mine', 'week', 'completed', 'drafts', 'archive'].includes(page) ? page : 'active'
  const canCreateProjectIssues = !project || hasProjectPermission(data, project, 'CREATE_ISSUES')
  const canEditProject = !project || hasProjectPermission(data, project, 'EDIT_ISSUES')
  const canManageProject = Boolean(project) && hasProjectPermission(data, project, 'MANAGE_PROJECT')
  const canManageSprints = Boolean(project) && hasProjectPermission(data, project, 'MANAGE_SPRINTS_RELEASES')
  const fetchMode: 'table' | 'board' | 'calendar' =
    view === 'backlog' || view === 'board' ? 'board' : view === 'releases' || view === 'table' ? 'table' : 'calendar'
  const request = { ...filters, scope, projectId: project?.id, q: query || filters.q }
  const tasks = useQuery({ queryKey: ['tasks', request, offset, fetchMode], queryFn: () => fetchTasks(request, offset, fetchMode) })
  const tagsQuery = useQuery({ queryKey: ['workspace-tags'], queryFn: getTags })
  const epicsQuery = useQuery({
    queryKey: ['project-epics', project?.id],
    queryFn: () => fetchTasks({ projectId: project!.id, issueType: 'EPIC', scope: 'active', sort: 'newest' }, 0, 'table'),
    enabled: Boolean(project),
  })
  const currentTasks = tasks.data?.items ?? []
  const canOrder = !!project && canEditProject && filters.sort === 'manual'

  function reorder(taskId: string, anchorId: string, direction: 'before' | 'after') {
    if (project) void action.run(() => moveProjectIssue(project.id, taskId, anchorId, direction), 'Backlog order saved.')
  }

  const today = todayIn(data.actor.timezone)
  function updateFilter(patch: Filters) {
    setFilters(old => ({ ...old, ...patch }))
    setOffset(0)
    setSelected([])
  }

  function canEditTask(task: Task) {
    const taskProj = data.projects.find(item => item.id === task.projectId)
    return (
      !task.archivedAt &&
      (data.actor.role === 'OWNER' ||
        [task.creator.id, task.assigneeId].includes(data.actor.id) ||
        hasProjectPermission(data, taskProj, 'EDIT_ISSUES'))
    )
  }

  function canChange(task: Task) {
    const taskProj = data.projects.find(item => item.id === task.projectId)
    return (
      canEditTask(task) ||
      (!task.archivedAt && hasProjectPermission(data, taskProj, 'TRANSITION_ISSUES'))
    )
  }

  function changeStatus(task: Task, statusId: string) {
    if (!canChange(task) || task.statusId === statusId) return
    const toStatus = getProjectStatuses(data, task.projectId).find(s => s.id === statusId) ?? data.statuses.find(s => s.id === statusId)
    const transition = findWorkflowTransition(data, task, statusId)
    if (toStatus && transitionNeedsDialog(task, toStatus, transition)) {
      setTransitionError('')
      setPendingTransition({ task, toStatus, transition })
      return
    }
    void action.run(() => updateTask(task.id, { version: task.version, statusId }), 'Status updated.')
  }

  const scopeKey = project?.id ?? `page:${page}`
  const activeSwimlane: SwimlaneMode = swimlaneByScope[scopeKey] ?? project?.swimlaneMode ?? 'NONE'
  const projectStatuses = getProjectStatuses(data, project?.id)
  const boardColumns = project ? resolveBoardColumns(data, project) : undefined

  async function bulk(fields: object) {
    if (await action.run(() => updateTasks(selected, fields), 'Issues updated.')) setSelected([])
  }

  async function quickAdd(taskTitle: string) {
    const result = await action.run(
      () => createTask({ title: taskTitle, projectId: project?.id, issueType: 'TASK', draft: scope === 'drafts' }),
      scope === 'drafts' ? 'Draft saved.' : 'Issue created.',
    )
    return Boolean(result)
  }

  const projectTeamUsers = project?.teamAccess?.flatMap(ta => {
    const team = (data.teams ?? []).find(t => t.id === ta.teamId)
    return team?.members.map(m => m.user.name) ?? []
  }) ?? []

  const projectMemberNames = project
    ? [
        ...new Set([
          ...data.users.filter(u => u.role === 'OWNER').map(u => u.name),
          ...project.access.map(grant => grant.user.name),
          ...projectTeamUsers,
        ]),
      ]
    : []

  const hasFilters = Boolean(
    filters.statusIds?.length ||
      filters.statusId ||
      filters.priorities?.length ||
      filters.priority ||
      filters.issueTypes?.length ||
      filters.issueType ||
      filters.epicId ||
      filters.sprintId ||
      filters.releaseId ||
      filters.tags?.length ||
      filters.tag ||
      filters.assigneeId ||
      filters.teamId ||
      filters.q,
  )

  const epicOptions = (epicsQuery.data?.items ?? []).map(ep => ({
    value: ep.id,
    label: `${ep.issueKey} · ${ep.title}`,
    color: ep.status.color,
  }))

  return (
    <>
      <div className="page-heading">
        <div>
          <div className="actions" style={{ gap: 11 }}>
            {project && (
              <span
                className="project-hero-icon"
                style={{
                  color: project.color,
                  background: `color-mix(in srgb, ${project.color} 14%, white)`,
                  borderColor: `color-mix(in srgb, ${project.color} 28%, white)`,
                }}
              >
                <FolderKanban size={18} color={project.color} />
              </span>
            )}
            <div className="stack" style={{ gap: 2 }}>
              <div className="actions" style={{ gap: 8 }}>
                <h1>{title}</h1>
                {project && <span className="issue-key-chip">{project.key}</span>}
              </div>
              {(project?.description || query) && (
                <p>{query ? `Results for “${query}”` : project?.description}</p>
              )}
            </div>
          </div>
          {project && openKnowledgeBase && (data.knowledgeBases ?? []).some(kb => kb.projects.some(p => p.project.id === project.id)) && (
            <div className="actions" style={{ marginTop: 6, gap: 6 }}>
              {(data.knowledgeBases ?? [])
                .filter(kb => kb.projects.some(p => p.project.id === project.id))
                .map(kb => (
                  <button
                    key={kb.id}
                    type="button"
                    className="pill"
                    onClick={() => openKnowledgeBase(kb.key)}
                    title={`Open Knowledge Base: ${kb.name}`}
                  >
                    <BookOpen size={11} color={kb.color} />
                    Docs: {kb.name}
                  </button>
                ))}
            </div>
          )}
        </div>
        <div className="actions">
          {project && (
            <button
              type="button"
              onClick={() => setOption('members')}
              title="Manage project members & access"
            >
              {projectMemberNames.length > 0 ? <AvatarStack names={projectMemberNames} max={3} /> : <Users size={14} />}
              <span>Members</span>
              <span className="nav-badge">{projectMemberNames.length}</span>
            </button>
          )}
          {project && canEditProject && (
            <button onClick={() => setOption('add')}>
              <Link2 size={14} /> Move issue here
            </button>
          )}
          {project && canManageProject && (
            <button className="icon" aria-label="Project settings" title="Project settings" onClick={() => setOption('project')}>
              <Settings2 size={16} />
            </button>
          )}
          {scope !== 'archive' && canCreateProjectIssues && (
            <>
              <button
                type="button"
                title="Create a Bug pre-filled from a Sentry / Datadog / LogRocket stack trace"
                onClick={() => setOption('fromAlert')}
              >
                <Activity size={14} /> From stack trace
              </button>
              <button
                className="primary"
                onClick={() => {
                  setCreateStatusId(undefined)
                  setCreateSprintId(undefined)
                  setOption('create')
                }}
              >
                <Plus size={15} strokeWidth={2.5} />
                {scope === 'drafts' ? 'New draft' : 'Create issue'}
              </button>
            </>
          )}
        </div>
      </div>

      <div className="toolbar">
        <div className="view-switch" aria-label="Issue view">
          {(
            [
              { id: 'board', label: 'Board', Icon: Columns3 },
              ...(project ? [{ id: 'backlog', label: 'Backlog & Sprints', Icon: Flag }] as const : []),
              { id: 'table', label: 'Issues', Icon: ListIcon },
              ...(project ? [{ id: 'releases', label: 'Releases', Icon: Rocket }] as const : []),
              { id: 'calendar', label: 'Calendar', Icon: CalendarDays },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              aria-pressed={view === id}
              onClick={() => {
                setView(id)
                setSelected([])
                setOffset(0)
              }}
            >
              <Icon size={15} />
              {label}
            </button>
          ))}
        </div>
        <div className="actions">
          {project && canViewDashboard && (
            <button
              type="button"
              className={showInsights ? 'secondary' : ''}
              aria-pressed={showInsights}
              onClick={() => setShowInsights(prev => !prev)}
            >
              <BarChart3 size={15} /> Insights
            </button>
          )}
          {view === 'board' && (
            <SelectField
              ariaLabel="Board swimlanes"
              value={activeSwimlane}
              variant="inline"
              align="end"
              options={[
                { value: 'NONE', label: 'No swimlanes' },
                { value: 'ASSIGNEE', label: 'Swimlane: Assignee' },
                { value: 'EPIC', label: 'Swimlane: Epic' },
                { value: 'TEAM', label: 'Swimlane: Team' },
                { value: 'PRIORITY', label: 'Swimlane: Priority' },
              ]}
              onChange={next => {
                const mode = next as SwimlaneMode
                setSwimlaneByScope(prev => ({ ...prev, [scopeKey]: mode }))
                if (project && canManageProject) {
                  void action.run(() => updateProject(project.id, { swimlaneMode: mode }))
                }
              }}
            />
          )}
          {view === 'board' && project && canManageProject && (
            <button type="button" onClick={() => setOption('columns')}>
              <Columns3 size={14} /> Columns
            </button>
          )}
          {scope !== 'archive' && isOwner && (
            <button type="button" onClick={() => setOption('import')}>
              <UploadCloud size={15} /> Import
            </button>
          )}
          <SelectField
            ariaLabel="Sort issues"
            value={filters.sort ?? 'newest'}
            variant="inline"
            align="end"
            options={[
              { value: 'newest', label: 'Newest first' },
              { value: 'due', label: 'Due date' },
              { value: 'priority', label: 'Priority' },
              { value: 'title', label: 'Summary' },
              ...(project ? [{ value: 'manual', label: 'Backlog order' }] : []),
            ]}
            onChange={sort => updateFilter({ sort })}
          />
          <details className="download-menu">
            <summary>
              <Download size={15} /> Export
            </summary>
            <div>
              <a href={url('/exports', { ...request, format: 'csv' })}>Download CSV</a>
              <a href={url('/exports', { ...request, format: 'xlsx' })}>Download Excel</a>
            </div>
          </details>
        </div>
      </div>

      <div className="toolbar filter-toolbar">
        <div className="search" style={{ width: 220, height: 30, background: '#f8fafc' }}>
          <Search size={13} />
          <input
            type="text"
            placeholder="Filter by key or summary…"
            aria-label="Filter in this view"
            value={filters.q ?? ''}
            onChange={event => updateFilter({ q: event.target.value || undefined })}
          />
          {filters.q && (
            <button
              type="button"
              className="ghost icon"
              style={{ width: 18, minWidth: 18, height: 18, minHeight: 18 }}
              onClick={() => updateFilter({ q: undefined })}
            >
              <X size={11} />
            </button>
          )}
        </div>

        <div className="actions">
          <FilterDropdown
            label="Type"
            options={issueTypes.map(t => ({ value: t, label: issueTypeLabels[t] }))}
            selected={filters.issueTypes ?? (filters.issueType ? [filters.issueType] : [])}
            onChange={next => updateFilter({ issueTypes: next.length ? (next as IssueType[]) : undefined, issueType: undefined })}
          />
          {epicOptions.length > 0 && (
            <FilterDropdown
              label="Epic"
              options={[{ value: 'none', label: 'No Epic' }, ...epicOptions]}
              selected={filters.epicId ? [filters.epicId] : []}
              onChange={next => updateFilter({ epicId: next.slice(-1)[0] })}
            />
          )}
          {project && (project.sprints?.length ?? 0) > 0 && (
            <FilterDropdown
              label="Sprint"
              options={[
                { value: 'backlog', label: 'Backlog' },
                ...(project.sprints ?? []).map(s => ({
                  value: s.id,
                  label: s.state === 'ACTIVE' ? `${s.name} (Active)` : s.name,
                })),
              ]}
              selected={filters.sprintId ? [filters.sprintId] : []}
              onChange={next => updateFilter({ sprintId: next.slice(-1)[0] })}
            />
          )}
          {project && (project.releases?.length ?? 0) > 0 && (
            <FilterDropdown
              label="Release"
              options={[
                { value: 'none', label: 'Unassigned release' },
                ...(project.releases ?? []).map(r => ({ value: r.id, label: r.name })),
              ]}
              selected={filters.releaseId ? [filters.releaseId] : []}
              onChange={next => updateFilter({ releaseId: next.slice(-1)[0] })}
            />
          )}
          <FilterDropdown
            label="Assignee"
            options={[
              { value: 'unassigned', label: 'Unassigned' },
              ...data.users.map(u => ({ value: u.id, label: u.name })),
            ]}
            selected={filters.assigneeId ? [filters.assigneeId] : []}
            onChange={next => updateFilter({ assigneeId: next.slice(-1)[0] })}
          />
          {(data.teams?.length ?? 0) > 0 && (
            <FilterDropdown
              label="Team"
              options={[
                { value: 'none', label: 'No team' },
                ...(data.teams ?? []).map(t => ({ value: t.id, label: `${t.name} (${t.key})`, color: t.color })),
              ]}
              selected={filters.teamId ? [filters.teamId] : []}
              onChange={next => updateFilter({ teamId: next.slice(-1)[0] })}
            />
          )}
          <FilterDropdown
            label="Status"
            options={projectStatuses.map(s => ({ value: s.id, label: s.name, color: s.color }))}
            selected={filters.statusIds ?? (filters.statusId ? [filters.statusId] : [])}
            onChange={next => updateFilter({ statusIds: next.length ? next : undefined, statusId: undefined })}
          />
          <FilterDropdown
            label="Priority"
            options={priorities.map(p => ({ value: p, label: titleCase(p) }))}
            selected={filters.priorities ?? (filters.priority ? [filters.priority] : [])}
            onChange={next => updateFilter({ priorities: next.length ? (next as Priority[]) : undefined, priority: undefined })}
          />
          <FilterDropdown
            label="Tag"
            options={(tagsQuery.data?.items ?? []).map(tag => ({ value: tag, label: '#' + tag }))}
            selected={filters.tags ?? (filters.tag ? [filters.tag] : [])}
            onChange={next => updateFilter({ tags: next.length ? next : undefined, tag: undefined })}
          />
          <button onClick={() => setOption('filters')}>
            <SlidersHorizontal size={14} /> Saved filters
          </button>
          {hasFilters && (
            <button
              type="button"
              className="ghost"
              onClick={() =>
                updateFilter({
                  statusId: undefined,
                  statusIds: undefined,
                  priority: undefined,
                  priorities: undefined,
                  issueType: undefined,
                  issueTypes: undefined,
                  epicId: undefined,
                  sprintId: undefined,
                  releaseId: undefined,
                  tag: undefined,
                  tags: undefined,
                  assigneeId: undefined,
                  teamId: undefined,
                  q: undefined,
                })
              }
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {project && canViewDashboard && showInsights && view !== 'calendar' && (
        <ListInsightsStrip projectId={project.id} statuses={projectStatuses} />
      )}

      {!!selected.length && (
        <div className="bulk-bar">
          <strong>{selected.length} selected</strong>
          {scope !== 'archive' && (
            <>
              <SelectField
                ariaLabel="Bulk status"
                value=""
                variant="inline"
                placeholder="Change status"
                options={projectStatuses.map(status => ({ value: status.id, label: status.name, color: status.color }))}
                onChange={statusId => void bulk({ statusId })}
              />
              {canEditProject && (
                <>
                  <SelectField
                    ariaLabel="Bulk priority"
                    value=""
                    variant="inline"
                    placeholder="Change priority"
                    options={priorities.map(priority => ({ value: priority, label: titleCase(priority) }))}
                    onChange={priority => void bulk({ priority })}
                  />
                  {project && (project.sprints?.length ?? 0) > 0 && (
                    <SelectField
                      ariaLabel="Bulk sprint"
                      value=""
                      variant="inline"
                      placeholder="Move to sprint"
                      options={[
                        { value: '__backlog__', label: 'Backlog' },
                        ...(project.sprints ?? []).map(s => ({ value: s.id, label: s.name })),
                      ]}
                      onChange={next => void bulk({ sprintId: next === '__backlog__' ? null : next })}
                    />
                  )}
                  {project && (project.releases?.length ?? 0) > 0 && (
                    <SelectField
                      ariaLabel="Bulk release"
                      value=""
                      variant="inline"
                      placeholder="Set release"
                      options={[
                        { value: '__none__', label: 'No release' },
                        ...(project.releases ?? []).map(r => ({ value: r.id, label: r.name })),
                      ]}
                      onChange={next => void bulk({ releaseId: next === '__none__' ? null : next })}
                    />
                  )}
                </>
              )}
            </>
          )}
          {canEditProject && (
            <button onClick={() => void bulk({ archived: scope !== 'archive' })}>
              {scope === 'archive' ? 'Restore' : 'Archive'}
            </button>
          )}
          <button type="button" className="ghost" onClick={() => setSelected([])}>Clear</button>
        </div>
      )}

      <Feedback value={action.feedback || tasks.error?.message} />

      {scope === 'archive' && data.projects.some(item => item.archivedAt) && (
        <section className="card stack panel">
          <h2>Archived projects</h2>
          {data.projects
            .filter(item => item.archivedAt)
            .map(item => (
              <div className="row item" key={item.id}>
                <div className="actions">
                  <span className="nav-code" style={{ background: item.color }}>{item.key}</span>
                  <strong>{item.name}</strong>
                </div>
                <button
                  onClick={async () => {
                    if (await action.run(() => updateProject(item.id, { archived: false }), 'Project restored.')) openProject(item.id)
                  }}
                >
                  <RotateCcw size={14} /> Restore project
                </button>
              </div>
            ))}
        </section>
      )}

      {tasks.isPending && view !== 'releases' ? (
        <Empty>Loading issues…</Empty>
      ) : tasks.isError && view !== 'releases' ? null : view === 'backlog' && project ? (
        <ProjectSprintsPanel
          project={project}
          issues={currentTasks}
          statuses={projectStatuses}
          canEdit={canManageSprints}
          openTask={openTask}
          onCreateInSprint={sprintId => {
            setCreateStatusId(undefined)
            setCreateSprintId(sprintId)
            setOption('create')
          }}
        />
      ) : view === 'releases' && project ? (
        <ProjectReleasesPanel
          project={project}
          canEdit={canManageSprints}
          onFilterRelease={releaseId => {
            updateFilter({ releaseId })
            setView('table')
          }}
        />
      ) : view === 'board' ? (
        <div className="stack" style={{ gap: 12 }}>
          {project && activeSprint && (
            <div className="sprint-banner">
              <div className="stack" style={{ gap: 3 }}>
                <div className="actions">
                  <span className="sprint-badge active">Active Sprint</span>
                  <strong style={{ fontSize: 14 }}>{activeSprint.name}</strong>
                  {(activeSprint.startDate || activeSprint.endDate) && (
                    <small>
                      {activeSprint.startDate ? readableDate(activeSprint.startDate) : '—'} → {activeSprint.endDate ? readableDate(activeSprint.endDate) : '—'}
                    </small>
                  )}
                </div>
                {activeSprint.goal && <small>{activeSprint.goal}</small>}
              </div>
              <div className="actions">
                <button
                  type="button"
                  className={filters.sprintId === activeSprint.id ? 'secondary' : ''}
                  onClick={() => updateFilter({ sprintId: filters.sprintId === activeSprint.id ? undefined : activeSprint.id })}
                >
                  {filters.sprintId === activeSprint.id ? 'Showing active sprint' : 'Filter to active sprint'}
                </button>
                <button type="button" onClick={() => setView('backlog')}>
                  Manage sprints
                </button>
              </div>
            </div>
          )}
          <TaskKanban
            statuses={projectStatuses}
            columns={boardColumns}
            swimlaneMode={activeSwimlane}
            currentTasks={currentTasks}
            today={today}
            pending={action.pending}
            openTask={openTask}
            openProject={openProject}
            canChange={canChange}
            canDropTask={(t, targetId) => getAllowedTargetStatuses(data, t).some(s => s.id === targetId)}
            changeStatus={changeStatus}
            onColumnAdd={
              scope !== 'archive' && canCreateProjectIssues
                ? statusId => {
                    setCreateStatusId(statusId)
                    setCreateSprintId(activeSprint?.id)
                    setOption('create')
                  }
                : undefined
            }
          />
        </div>
      ) : view === 'calendar' ? (
        <TaskCalendar tasks={currentTasks} open={openTask} today={today} />
      ) : scope === 'drafts' && currentTasks.length ? (
        <div className="stack">
          {currentTasks.map(draft => (
            <div className="card panel row" key={draft.id}>
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="actions" style={{ gap: 6 }}>
                  <IssueTypeIcon type={draft.issueType} size={14} />
                  <span className="issue-key-chip">{draft.issueKey}</span>
                  <button className="task-name" onClick={() => openTask(draft.issueKey)}>{draft.title}</button>
                </div>
                <div className="task-meta">
                  <span className="pill">Draft</span>
                  {draft.dueDate && <span>Due {draft.dueDate}</span>}
                </div>
              </div>
              <div className="actions">
                <button
                  className="secondary"
                  disabled={action.pending}
                  onClick={() => void action.run(() => updateTask(draft.id, { version: draft.version, draft: false }), 'Draft published.')}
                >
                  Publish
                </button>
                <button
                  className="danger"
                  disabled={action.pending}
                  onClick={() => setConfirmDiscard(draft)}
                >
                  <Trash2 size={14} /> Discard
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : currentTasks.length ? (
        <div className="table-card">
          <TaskTable
            currentTasks={currentTasks}
            selected={selected}
            setSelected={setSelected}
            statuses={projectStatuses}
            users={data.users}
            today={today}
            canOrder={canOrder}
            pending={action.pending}
            openTask={openTask}
            openProject={openProject}
            canChange={canEditTask}
            canTransition={canChange}
            getAllowedStatuses={t => getAllowedTargetStatuses(data, t)}
            changeStatus={changeStatus}
            changePriority={(task, priority) =>
              void action.run(() => updateTask(task.id, { version: task.version, priority }), 'Priority updated.')
            }
            changeAssignee={(task, assigneeId) =>
              void action.run(() => updateTask(task.id, { version: task.version, assigneeId }), 'Assignee updated.')
            }
            changeDueDate={(task, dueDate) =>
              void action.run(() => updateTask(task.id, { version: task.version, dueDate }), 'Due date updated.')
            }
            renameTask={(task, nextTitle) =>
              void action.run(() => updateTask(task.id, { version: task.version, title: nextTitle }), 'Issue renamed.')
            }
            quickCreate={scope !== 'archive' && scope !== 'completed' && canCreateProjectIssues ? quickAdd : undefined}
            reorder={reorder}
          />
          <div className="pagination">
            <span>{offset + 1}–{offset + currentTasks.length} of {tasks.data?.total}</span>
            <button
              className="icon"
              aria-label="Previous page"
              disabled={!offset}
              onClick={() => { setOffset(Math.max(0, offset - taskPageSize)); setSelected([]) }}
            >
              <ChevronLeft size={16} />
            </button>
            <button
              className="icon"
              aria-label="Next page"
              disabled={offset + taskPageSize >= (tasks.data?.total ?? 0)}
              onClick={() => { setOffset(offset + taskPageSize); setSelected([]) }}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      ) : (
        <Empty>
          <SearchX size={26} />
          <h2>No issues found</h2>
          {scope !== 'archive' && canCreateProjectIssues && (
            <button
              className="primary"
              onClick={() => {
                setCreateStatusId(undefined)
                setCreateSprintId(undefined)
                setOption('create')
              }}
            >
              Create an issue
            </button>
          )}
        </Empty>
      )}

      {option === 'create' && (
        <CreateTaskDialog
          data={data}
          projectId={project?.id}
          sprintId={createSprintId}
          initialStatusId={createStatusId}
          draft={scope === 'drafts'}
          onOpenDrafts={openDrafts}
          close={() => {
            setOption(null)
            setCreateSprintId(undefined)
          }}
          onCreated={() => action.setFeedback(scope === 'drafts' ? 'Draft saved.' : 'Issue created.', 'success')}
        />
      )}
      {option === 'fromAlert' && (
        <CreateFromAlertDialog
          data={data}
          defaultProjectId={project?.id}
          onCreated={issueKey => openTask(issueKey)}
          close={() => setOption(null)}
        />
      )}
      {option === 'members' && project && (
        <ListMembersDialog data={data} project={project} close={() => setOption(null)} />
      )}
      {option === 'project' && project && (
        <ListSettingsDialog
          data={data}
          project={project}
          close={() => setOption(null)}
          openMembers={() => setOption('members')}
          openBoardColumns={() => setOption('columns')}
          archived={() => {
            setOption(null)
            openProject('')
          }}
        />
      )}
      {option === 'columns' && project && (
        <BoardColumnsDialog project={project} data={data} close={() => setOption(null)} />
      )}
      {pendingTransition && (
        <TransitionDialog
          task={pendingTransition.task}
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
              await updateTask(pendingTransition.task.id, { version: pendingTransition.task.version, ...fields })
              const label = pendingTransition.toStatus.name
              setPendingTransition(null)
              await action.run(async () => true, `Moved to ${label}.`)
            } catch (err) {
              setTransitionError(err instanceof Error ? err.message : 'Unable to transition issue.')
            }
          }}
        />
      )}
      {option === 'add' && project && <AddExistingTasksDialog project={project} close={() => setOption(null)} />}
      {option === 'import' && <ImportTasksDialog data={data} defaultProjectId={project?.id ?? ''} close={() => setOption(null)} />}
      {option === 'filters' && (
        <TaskFilterDialog
          data={data}
          filters={filters}
          query={query}
          updateFilter={updateFilter}
          action={action}
          applyFilter={saved => {
            setFilters(saved)
            setOffset(0)
            setSelected([])
          }}
          close={() => setOption(null)}
        />
      )}
      {confirmDiscard && (
        <ConfirmDialog
          title="Discard draft"
          message={`Permanently delete “${confirmDiscard.title}”? This cannot be undone.`}
          confirmLabel="Discard draft"
          danger
          pending={action.pending}
          onCancel={() => setConfirmDiscard(null)}
          onConfirm={() => {
            const target = confirmDiscard
            setConfirmDiscard(null)
            void action.run(() => deleteDraft(target.id), 'Draft discarded.')
          }}
        />
      )}
    </>
  )
}
