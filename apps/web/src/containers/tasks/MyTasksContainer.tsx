import { useQuery } from '@tanstack/react-query'
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  LineChart,
  Plus,
  Search,
  SearchX,
  Sparkles,
  UploadCloud,
  X,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { Avatar } from '../../components/common/Avatar'
import { Empty, Feedback } from '../../components/common/Feedback'
import { FilterDropdown } from '../../components/common/FilterDropdown'
import { IssueTypeIcon } from '../../components/common/IssueTypeBadge'
import { PriorityFlag } from '../../components/common/PriorityFlag'
import { StatusBadge } from '../../components/common/StatusBadge'
import { CreateTaskDialog } from '../../components/tasks/CreateTaskDialog'
import { ImportTasksDialog } from '../../components/tasks/ImportTasksDialog'
import { TaskTable } from '../../components/tasks/TaskTable'
import { TransitionDialog } from '../../components/tasks/TransitionDialog'
import { SelectField } from '../../components/ui/SelectField'
import { issueTypeLabels, issueTypes, priorities } from '../../constants/task'
import { useAction } from '../../hooks/useAction'
import { url } from '../../services/http/client'
import { createTask, fetchTasks, getMyStats, getMyTasks, getTags, taskPageSize, updateTask, updateTasks } from '../../services/tasks/tasks.api'
import { type Filters, type IssueType, type Priority, type Relationship, type Task } from '../../types/tasks'
import { type Status, type WorkflowTransitionDef, type Workspace } from '../../types/workspace'
import { formattedToday, readableDate, timeOfDayIn, titleCase, todayIn } from '../../utils/format'
import { hasProjectPermission } from '../../utils/permissions'
import { findWorkflowTransition, getAllowedTargetStatuses, getProjectStatuses, transitionNeedsDialog } from '../../utils/workflow'

const RELATIONSHIPS: { id: Relationship; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'assigned', label: 'Assigned to me' },
  { id: 'created', label: 'Reported by me' },
]

export function MyTasksContainer({
  data,
  openTask,
  openProject,
  openDrafts,
}: {
  data: Workspace
  openTask: (id: string) => void
  openProject?: (id: string) => void
  openDrafts?: () => void
}) {
  const action = useAction()
  const [viewMode, setViewMode] = useState<'all' | 'date'>('all')
  const [relationship, setRelationship] = useState<Relationship>('all')
  const [statusIds, setStatusIds] = useState<string[]>([])
  const [selectedPriorities, setSelectedPriorities] = useState<Priority[]>([])
  const [selectedIssueTypes, setSelectedIssueTypes] = useState<IssueType[]>([])
  const [selectedTags, setSelectedTags] = useState<string[]>([])
  const [selectedProjectId, setSelectedProjectId] = useState<string[]>([])
  const [searchText, setSearchText] = useState('')
  const [selectedDate, setSelectedDate] = useState<string>('')
  const [offset, setOffset] = useState(0)
  const [selected, setSelected] = useState<string[]>([])
  const [showCreate, setShowCreate] = useState(false)
  const [showImport, setShowImport] = useState(false)
  const [railCollapsed, setRailCollapsed] = useState(false)
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    overdue: true,
    dueToday: true,
    dueThisWeek: true,
    upcoming: true,
    unscheduled: false,
    awaitingMe: true,
  })

  const today = todayIn(data.actor.timezone)
  const greetingTime = timeOfDayIn(data.actor.timezone)
  const firstName = data.actor.name.split(/\s+/)[0] || data.actor.name

  const statsQuery = useQuery({ queryKey: ['my-stats'], queryFn: getMyStats })
  const tagsQuery = useQuery({ queryKey: ['workspace-tags'], queryFn: getTags })

  const activeProjects = data.projects.filter(project => !project.archivedAt)
  const canCreateInAnyProject = activeProjects.some(project =>
    hasProjectPermission(data, project, 'CREATE_ISSUES'),
  )
  const request: Filters = useMemo(() => ({
    scope: 'mine',
    relationship,
    statusIds: statusIds.length ? statusIds : undefined,
    priorities: selectedPriorities.length ? selectedPriorities : undefined,
    issueTypes: selectedIssueTypes.length ? selectedIssueTypes : undefined,
    tags: selectedTags.length ? selectedTags : undefined,
    projectId: selectedProjectId[0],
    q: searchText.trim() || undefined,
    dueFrom: selectedDate || undefined,
    dueTo: selectedDate || undefined,
    sort: 'due',
  }), [relationship, statusIds, selectedPriorities, selectedIssueTypes, selectedTags, selectedProjectId, searchText, selectedDate])

  const tableQuery = useQuery({
    queryKey: ['tasks', request, offset, 'table'],
    queryFn: () => fetchTasks(request, offset, 'table'),
    enabled: viewMode === 'all',
  })

  const dateQuery = useQuery({
    queryKey: ['my-tasks-bucketed', relationship, statusIds, selectedPriorities, selectedIssueTypes, selectedTags, selectedProjectId, searchText],
    queryFn: () =>
      getMyTasks({
        relationship,
        statusIds: statusIds.length ? statusIds : undefined,
        priorities: selectedPriorities.length ? selectedPriorities : undefined,
        issueTypes: selectedIssueTypes.length ? selectedIssueTypes : undefined,
        tags: selectedTags.length ? selectedTags : undefined,
        projectId: selectedProjectId[0],
        q: searchText.trim() || undefined,
      }),
    enabled: viewMode === 'date',
  })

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

  const [pendingTransition, setPendingTransition] = useState<{
    task: Task
    toStatus: Status
    transition?: WorkflowTransitionDef
  } | null>(null)
  const [transitionError, setTransitionError] = useState('')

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

  async function quickAdd(title: string) {
    const result = await action.run(
      () => createTask({
        title,
        projectId: selectedProjectId[0] || activeProjects[0]?.id,
        issueType: 'TASK',
        assigneeId: data.actor.id,
        dueDate: selectedDate || null,
      }),
      'Issue created.',
    )
    return Boolean(result)
  }

  async function bulk(fields: object) {
    if (await action.run(() => updateTasks(selected, fields), 'Issues updated.')) setSelected([])
  }

  const hasFilters =
    relationship !== 'all' ||
    statusIds.length > 0 ||
    selectedPriorities.length > 0 ||
    selectedIssueTypes.length > 0 ||
    selectedTags.length > 0 ||
    selectedProjectId.length > 0 ||
    searchText.trim() !== '' ||
    selectedDate !== ''

  function clearFilters() {
    setRelationship('all')
    setStatusIds([])
    setSelectedPriorities([])
    setSelectedIssueTypes([])
    setSelectedTags([])
    setSelectedProjectId([])
    setSearchText('')
    setSelectedDate('')
    setOffset(0)
    setSelected([])
  }

  const currentTasks = tableQuery.data?.items ?? []
  const stats = statsQuery.data

  const month = today.slice(0, 7)
  const monthStart = new Date(month + '-01T00:00:00Z')
  const leadingBlanks = (monthStart.getUTCDay() + 6) % 7
  const daysInMonth = new Date(Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() + 1, 0)).getUTCDate()
  const dueDateDots = useMemo(() => {
    const set = new Set<string>()
    for (const task of currentTasks) if (task.dueDate && !task.status.isComplete) set.add(task.dueDate)
    if (dateQuery.data) {
      const s = dateQuery.data.sections
      for (const task of [...s.overdue, ...s.dueToday, ...s.dueThisWeek, ...s.upcoming]) {
        if (task.dueDate) set.add(task.dueDate)
      }
    }
    return set
  }, [currentTasks, dateQuery.data])

  const weeklyTarget = stats?.weeklyTarget ?? 8
  const closedThisWeek = stats?.closedThisWeek ?? 0
  const targetPct = Math.min(100, Math.round((closedThisWeek / Math.max(1, weeklyTarget)) * 100))

  const dateBuckets = dateQuery.data
    ? [
        { key: 'overdue', title: 'Overdue', color: 'var(--error)', items: dateQuery.data.sections.overdue },
        { key: 'dueToday', title: 'Due today', color: 'var(--warning)', items: dateQuery.data.sections.dueToday },
        { key: 'dueThisWeek', title: 'Due this week', color: 'var(--blue)', items: dateQuery.data.sections.dueThisWeek },
        { key: 'upcoming', title: 'Upcoming', color: 'var(--purple)', items: dateQuery.data.sections.upcoming },
        { key: 'unscheduled', title: 'Unscheduled', color: 'var(--ink-3)', items: dateQuery.data.sections.unscheduled },
        { key: 'awaitingMe', title: 'Reported by me', color: 'var(--orange)', items: dateQuery.data.sections.awaitingMe },
      ]
    : []

  return (
    <div className="mytasks-shell">
      <div className="mytasks-main">
        <div className="page-heading">
          <div>
            <h1 className="greeting-title">Good {greetingTime}, {firstName}</h1>
            <p className="greeting-date">{formattedToday(data.actor.timezone)}</p>
          </div>
          <div className="actions">
            <div className="view-switch" role="radiogroup" aria-label="Your Work view">
              <button type="button" aria-pressed={viewMode === 'all'} onClick={() => setViewMode('all')}>
                All issues
              </button>
              <button type="button" aria-pressed={viewMode === 'date'} onClick={() => setViewMode('date')}>
                By date
              </button>
            </div>
            {data.actor.role === 'OWNER' && (
              <button type="button" onClick={() => setShowImport(true)}>
                <UploadCloud size={14} /> Import
              </button>
            )}
            <details className="download-menu">
              <summary><Download size={14} /> Export</summary>
              <div>
                <a href={url('/exports', { ...request, format: 'csv' })}>Download CSV</a>
                <a href={url('/exports', { ...request, format: 'xlsx' })}>Download Excel</a>
              </div>
            </details>
            <button type="button" className="primary" onClick={() => setShowCreate(true)}>
              <Plus size={15} strokeWidth={2.5} /> Create issue
            </button>
          </div>
        </div>

        <div className="brief-card">
          <div className="brief-icon"><Sparkles size={16} /></div>
          <div>
            <div className="brief-eyebrow">Your Work Summary</div>
            <p className="brief-text">
              {stats ? (
                <>
                  You’ve resolved <strong>{stats.closedThisWeek} {stats.closedThisWeek === 1 ? 'issue' : 'issues'}</strong> this week
                  {' · '}
                  <span className="brief-due">{stats.dueTodayCount} due today</span>
                  {' · '}
                  <span className="brief-over">{stats.overdueCount} overdue</span>
                  {' · '}
                  <strong>{stats.openCount}</strong> open across Projects.
                </>
              ) : (
                'Summarizing your week…'
              )}
            </p>
          </div>
        </div>

        <div className="toolbar">
          <div className="chip-bar" role="group" aria-label="Issue relationship">
            {RELATIONSHIPS.map(item => (
              <button
                key={item.id}
                type="button"
                className={'filter-chip' + (relationship === item.id ? ' active' : '')}
                onClick={() => {
                  setRelationship(item.id)
                  setOffset(0)
                  setSelected([])
                }}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="actions">
            <div className="search" style={{ width: 210, height: 30, background: 'var(--white)' }}>
              <Search size={13} />
              <input
                type="text"
                placeholder="Filter by key or summary…"
                aria-label="Filter Your Work"
                value={searchText}
                onChange={event => {
                  setSearchText(event.target.value)
                  setOffset(0)
                }}
              />
              {searchText && (
                <button
                  type="button"
                  className="ghost icon"
                  style={{ width: 18, minWidth: 18, height: 18, minHeight: 18 }}
                  onClick={() => setSearchText('')}
                >
                  <X size={11} />
                </button>
              )}
            </div>

            <FilterDropdown
              label="Type"
              options={issueTypes.map(type => ({ value: type, label: issueTypeLabels[type] }))}
              selected={selectedIssueTypes}
              onChange={next => { setSelectedIssueTypes(next as IssueType[]); setOffset(0) }}
            />
            <FilterDropdown
              label="Status"
              options={data.statuses.map(status => ({ value: status.id, label: status.name, color: status.color }))}
              selected={statusIds}
              onChange={next => { setStatusIds(next); setOffset(0) }}
            />
            <FilterDropdown
              label="Priority"
              options={priorities.map(p => ({ value: p, label: titleCase(p) }))}
              selected={selectedPriorities}
              onChange={next => { setSelectedPriorities(next as Priority[]); setOffset(0) }}
            />
            <FilterDropdown
              label="Tag"
              options={(tagsQuery.data?.items ?? []).map(tag => ({ value: tag, label: '#' + tag }))}
              selected={selectedTags}
              onChange={next => { setSelectedTags(next); setOffset(0) }}
            />
            {activeProjects.length > 0 && (
              <FilterDropdown
                label="Project"
                align="right"
                options={activeProjects.map(project => ({ value: project.id, label: `${project.name} (${project.key})`, color: project.color }))}
                selected={selectedProjectId}
                onChange={next => { setSelectedProjectId(next.slice(-1)); setOffset(0) }}
              />
            )}
            {hasFilters && (
              <button type="button" className="ghost" onClick={clearFilters}>
                Clear all
              </button>
            )}
          </div>
        </div>

        {selectedDate && (
          <div className="filter-line">
            <span>Showing issues due on <strong>{readableDate(selectedDate, { weekday: 'short', month: 'short', day: 'numeric' })}</strong></span>
            <button type="button" className="ghost" onClick={() => setSelectedDate('')}>Show all dates</button>
          </div>
        )}

        {!!selected.length && viewMode === 'all' && (
          <div className="bulk-bar">
            <strong>{selected.length} selected</strong>
            <SelectField
              ariaLabel="Bulk status"
              value=""
              variant="inline"
              placeholder="Change status"
              options={data.statuses.map(status => ({ value: status.id, label: status.name, color: status.color }))}
              onChange={statusId => void bulk({ statusId })}
            />
            <SelectField
              ariaLabel="Bulk priority"
              value=""
              variant="inline"
              placeholder="Change priority"
              options={priorities.map(priority => ({ value: priority, label: titleCase(priority) }))}
              onChange={priority => void bulk({ priority })}
            />
            <button type="button" onClick={() => void bulk({ archived: true })}>Archive</button>
            <button type="button" className="ghost" onClick={() => setSelected([])}>Clear</button>
          </div>
        )}

        <Feedback value={action.feedback || tableQuery.error?.message || dateQuery.error?.message} />

        {viewMode === 'all' ? (
          tableQuery.isPending ? (
            <Empty>Loading your issues…</Empty>
          ) : currentTasks.length ? (
            <div className="table-card">
              <TaskTable
                currentTasks={currentTasks}
                selected={selected}
                setSelected={setSelected}
                statuses={data.statuses}
                users={data.users}
                today={today}
                canOrder={false}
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
                renameTask={(task, title) =>
                  void action.run(() => updateTask(task.id, { version: task.version, title }), 'Issue renamed.')
                }
                quickCreate={canCreateInAnyProject ? quickAdd : undefined}
                reorder={() => {}}
              />
              <div className="pagination">
                <span>{offset + 1}–{offset + currentTasks.length} of {tableQuery.data?.total}</span>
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
                  disabled={offset + taskPageSize >= (tableQuery.data?.total ?? 0)}
                  onClick={() => { setOffset(offset + taskPageSize); setSelected([]) }}
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
          ) : (
            <div className="table-card">
              <Empty>
                <SearchX size={26} />
                <h2>{hasFilters ? 'No matching issues' : 'Nothing assigned to you yet'}</h2>
                <p>{hasFilters ? 'Try clearing some filters or switching relationship tabs.' : 'Create your first issue below or click + Create issue.'}</p>
                {hasFilters ? (
                  <button type="button" onClick={clearFilters}>Clear filters</button>
                ) : canCreateInAnyProject ? (
                  <button type="button" className="primary" onClick={() => setShowCreate(true)}>Create an issue</button>
                ) : null}
              </Empty>
              {canCreateInAnyProject && (
                <div className="quick-add-row">
                  <Plus size={15} color="var(--ink-3)" />
                  <input
                    type="text"
                    placeholder="Quick add an issue…"
                    onKeyDown={event => {
                      if (event.key === 'Enter' && event.currentTarget.value.trim()) {
                        const target = event.currentTarget
                        void quickAdd(target.value.trim()).then(ok => { if (ok) target.value = '' })
                      }
                    }}
                  />
                </div>
              )}
            </div>
          )
        ) : dateQuery.isPending ? (
          <Empty>Loading date buckets…</Empty>
        ) : dateBuckets.every(bucket => bucket.items.length === 0) ? (
          <Empty>
            <SearchX size={26} />
            <h2>All caught up</h2>
            <p>{hasFilters ? 'No open issues match your active filters.' : 'You have no open issues across your date buckets.'}</p>
            {hasFilters && <button type="button" onClick={clearFilters}>Clear filters</button>}
          </Empty>
        ) : (
          <div className="stack">
            {dateBuckets.map(bucket => {
              if (!bucket.items.length) return null
              const isOpen = openSections[bucket.key] ?? true
              return (
                <section className="date-section" key={bucket.key}>
                  <button
                    type="button"
                    className={'date-section-head' + (!isOpen ? ' collapsed' : '')}
                    aria-expanded={isOpen}
                    onClick={() => setOpenSections(prev => ({ ...prev, [bucket.key]: !isOpen }))}
                  >
                    <span className="date-section-accent" style={{ background: bucket.color }} />
                    {isOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                    <strong style={{ fontSize: 13 }}>{bucket.title}</strong>
                    <span className="date-section-count">{bucket.items.length}</span>
                  </button>
                  {isOpen && (
                    <div>
                      {bucket.items.map(task => {
                        const allowed = getAllowedTargetStatuses(data, task)
                        return (
                          <div className="date-section-row" key={task.id}>
                            <div className="grow" style={{ minWidth: 0 }}>
                              <div className="actions nowrap" style={{ gap: 6 }}>
                                <IssueTypeIcon type={task.issueType} size={14} />
                                <span className="issue-key-chip">{task.issueKey}</span>
                                <button className="task-name" onClick={() => openTask(task.issueKey)}>
                                  {task.title}
                                </button>
                              </div>
                              <div className="task-meta">
                                {task.linkedProjects?.map(({ project: lp }) => (
                                  <button
                                    key={lp.id}
                                    type="button"
                                    className="pill"
                                    style={{ minHeight: 20, padding: '1px 8px', fontSize: 11 }}
                                    onClick={() => openProject?.(lp.id)}
                                    title={`Linked project: ${lp.name}`}
                                  >
                                    <span className="pill-dot" style={{ background: lp.color }} />
                                    +{lp.key}
                                  </button>
                                ))}
                                {task.epic && (
                                  <button type="button" className="epic-pill" onClick={() => openTask(task.epic!.issueKey)}>
                                    <IssueTypeIcon type="EPIC" size={11} />
                                    {task.epic.issueKey}
                                  </button>
                                )}
                                {task.dueDate && (
                                  <span className={task.dueDate < today ? 'overdue' : ''}>
                                    {readableDate(task.dueDate)}
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="actions nowrap">
                              <PriorityFlag priority={task.priority} />
                              <SelectField
                                ariaLabel={'Status for ' + task.title}
                                value={task.statusId}
                                variant="badge"
                                align="end"
                                disabled={action.pending || !canChange(task)}
                                renderTrigger={<StatusBadge status={task.status} />}
                                options={allowed.map(status => ({
                                  value: status.id,
                                  label: status.name,
                                  color: status.color,
                                }))}
                                onChange={statusId => changeStatus(task, statusId)}
                              />
                              {task.assignee && <Avatar name={task.assignee.name} size={22} />}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </section>
              )
            })}
          </div>
        )}
      </div>

      <aside className={'overview-rail' + (railCollapsed ? ' collapsed' : '')} aria-label="This week overview">
        <button
          type="button"
          className="icon rail-toggle"
          title={railCollapsed ? 'Expand overview panel' : 'Collapse overview panel'}
          aria-label={railCollapsed ? 'Expand overview panel' : 'Collapse overview panel'}
          aria-expanded={!railCollapsed}
          onClick={() => setRailCollapsed(prev => !prev)}
        >
          {railCollapsed ? <ChevronLeft size={15} /> : <ChevronRight size={15} />}
        </button>

        {!railCollapsed && (
          <>
            <div className="rail-card">
              <div className="row">
                <span className="rail-heading">{readableDate(month + '-01', { month: 'long', year: 'numeric' })}</span>
                {selectedDate && (
                  <button
                    type="button"
                    className="ghost"
                    style={{ minHeight: 22, padding: '0 6px', fontSize: 11 }}
                    onClick={() => setSelectedDate('')}
                  >
                    Clear
                  </button>
                )}
              </div>
              <div className="mini-cal-grid">
                {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((dow, i) => (
                  <span key={i} className="mini-cal-dow">{dow}</span>
                ))}
                {Array.from({ length: leadingBlanks }).map((_, i) => (
                  <span key={'b-' + i} />
                ))}
                {Array.from({ length: daysInMonth }, (_, index) => {
                  const day = index + 1
                  const iso = month + '-' + String(day).padStart(2, '0')
                  const isToday = iso === today
                  const isSelected = iso === selectedDate
                  const hasDot = dueDateDots.has(iso)
                  return (
                    <button
                      key={iso}
                      type="button"
                      className={'mini-cal-day' + (isToday ? ' today' : '') + (isSelected ? ' selected' : '')}
                      onClick={() => {
                        setViewMode('all')
                        setSelectedDate(prev => (prev === iso ? '' : iso))
                        setOffset(0)
                      }}
                    >
                      {day}
                      {hasDot && <span className="mini-cal-dot" />}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="rail-card">
              <div className="rail-heading"><LineChart size={13} /> This week</div>
              <div className="stat-grid-2">
                <div className="stat-mini">
                  <span className="stat-mini-label">Closed</span>
                  <span className="stat-mini-value" style={{ color: 'var(--green-700)' }}>
                    {stats ? stats.closedThisWeek : '—'}
                  </span>
                </div>
                <div className="stat-mini">
                  <span className="stat-mini-label">On time</span>
                  <span className="stat-mini-value">{stats ? `${stats.onTimePct}%` : '—'}</span>
                </div>
                <div className="stat-mini">
                  <span className="stat-mini-label">Overdue</span>
                  <span className="stat-mini-value" style={{ color: 'var(--error)' }}>
                    {stats ? stats.overdueCount : '—'}
                  </span>
                </div>
                <div className="stat-mini">
                  <span className="stat-mini-label">Open</span>
                  <span className="stat-mini-value" style={{ color: 'var(--orange-700)' }}>
                    {stats ? stats.openCount : '—'}
                  </span>
                </div>
              </div>
              <div className="stack" style={{ gap: 6 }}>
                <div className="row" style={{ fontSize: 11.5 }}>
                  <span className="muted">Weekly target</span>
                  <strong>{closedThisWeek} / {weeklyTarget}</strong>
                </div>
                <div className="target-bar-track">
                  <div className="target-bar-fill" style={{ width: `${targetPct}%` }} />
                </div>
              </div>
            </div>
          </>
        )}
      </aside>

      {showCreate && (
        <CreateTaskDialog
          data={data}
          onOpenDrafts={openDrafts}
          onCreated={() => action.setFeedback('Issue created.', 'success')}
          close={() => setShowCreate(false)}
        />
      )}
      {showImport && <ImportTasksDialog data={data} close={() => setShowImport(false)} />}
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
    </div>
  )
}
