import { ChevronDown, ChevronRight, Clock, GitBranch, Layers, MessageSquare, Paperclip, Plus, Rocket } from 'lucide-react'
import { useState } from 'react'
import { type Task } from '../../types/tasks'
import { type Status, type SwimlaneMode } from '../../types/workspace'
import { formatDuration, readableDate, titleCase } from '../../utils/format'
import type { ResolvedBoardColumn } from '../../utils/workflow'
import { Avatar } from '../common/Avatar'
import { IssueTypeIcon } from '../common/IssueTypeBadge'
import { PriorityFlag } from '../common/PriorityFlag'

type SwimlaneGroup = {
  id: string
  label: string
  tasks: Task[]
  avatarName?: string | null
  color?: string | null
}

function buildSwimlanes(tasks: Task[], mode: SwimlaneMode): SwimlaneGroup[] {
  if (mode === 'NONE') return [{ id: 'all', label: '', tasks }]
  const map = new Map<string, SwimlaneGroup>()
  const ensure = (id: string, label: string, extra?: { avatarName?: string | null; color?: string | null }) => {
    let group = map.get(id)
    if (!group) {
      group = { id, label, tasks: [], ...extra }
      map.set(id, group)
    }
    return group
  }
  if (mode === 'PRIORITY') {
    for (const p of ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'] as const) {
      const items = tasks.filter(t => t.priority === p)
      if (items.length) map.set(p, { id: p, label: titleCase(p), tasks: items })
    }
    return [...map.values()]
  }
  for (const task of tasks) {
    if (mode === 'ASSIGNEE') {
      const key = task.assigneeId ?? '__unassigned'
      const g = ensure(key, task.assignee?.name ?? 'Unassigned', { avatarName: task.assignee?.name })
      g.tasks.push(task)
    } else if (mode === 'EPIC') {
      const key = task.epicId ?? '__no_epic'
      const g = ensure(key, task.epic ? `${task.epic.issueKey} · ${task.epic.title}` : 'Issues without Epic')
      g.tasks.push(task)
    } else if (mode === 'TEAM') {
      const key = task.teamId ?? '__no_team'
      const g = ensure(key, task.team ? `${task.team.name} (${task.team.key})` : 'No team', { color: task.team?.color })
      g.tasks.push(task)
    }
  }
  return [...map.values()]
}

export function TaskKanban({
  statuses,
  columns,
  swimlaneMode = 'NONE',
  currentTasks,
  today,
  pending,
  openTask,
  openProject,
  canChange,
  canDropTask,
  changeStatus,
  onColumnAdd,
}: {
  statuses: Status[]
  columns?: ResolvedBoardColumn[]
  swimlaneMode?: SwimlaneMode
  currentTasks: Task[]
  today?: string
  pending: boolean
  openTask: (id: string) => void
  openProject?: (id: string) => void
  canChange: (task: Task) => boolean
  canDropTask?: (task: Task, targetStatusId: string) => boolean
  changeStatus: (task: Task, statusId: string) => void
  onColumnAdd?: (statusId: string) => void
}) {
  const [dragged, setDragged] = useState<string | null>(null)
  const [overTarget, setOverTarget] = useState<string | null>(null)
  const [collapsedLanes, setCollapsedLanes] = useState<Record<string, boolean>>({})
  const draggedTask = currentTasks.find(item => item.id === dragged)

  const resolvedColumns: ResolvedBoardColumn[] =
    columns?.length
      ? columns
      : statuses.map(s => ({
          id: s.id,
          name: s.name,
          statuses: [s],
          primaryStatusId: s.id,
          wipLimit: null,
        }))

  function pickDropStatus(task: Task, col: ResolvedBoardColumn): Status | undefined {
    return (
      col.statuses.find(
        s =>
          (!s.allowedTypes?.length || s.allowedTypes.includes(task.issueType)) &&
          (!canDropTask || canDropTask(task, s.id)),
      ) ?? undefined
    )
  }

  function renderColumnsGrid(laneTasks: Task[], laneId: string, hideHeader = false) {
    return (
      <div className="kanban" tabIndex={hideHeader ? undefined : 0} role="region" aria-label={hideHeader ? undefined : 'Project board'}>
        {resolvedColumns.map(col => {
          const statusIds = new Set(col.statuses.map(s => s.id))
          const cards = laneTasks.filter(task => statusIds.has(task.statusId))
          const allColumnCount = currentTasks.filter(task => statusIds.has(task.statusId)).length
          const overWip = Boolean(col.wipLimit && allColumnCount > col.wipLimit)
          const dropStatus = draggedTask ? pickDropStatus(draggedTask, col) : undefined
          const allowedDrop = !draggedTask || Boolean(dropStatus)
          const dropKey = `${laneId}:${col.id}`
          const isOver = overTarget === dropKey && allowedDrop
          const headingColor = col.statuses[0]?.color ?? 'var(--accent)'

          return (
            <section
              key={col.id}
              className={'kanban-column' + (isOver ? ' drag-over' : '') + (overWip ? ' wip-over' : '')}
              style={{
                '--col-color': headingColor,
                ...(draggedTask && !allowedDrop ? { opacity: 0.48 } : {}),
              } as React.CSSProperties}
              onDragOver={event => {
                if (dragged && allowedDrop) {
                  event.preventDefault()
                  setOverTarget(dropKey)
                }
              }}
              onDragLeave={() => {
                if (overTarget === dropKey) setOverTarget(null)
              }}
              onDrop={event => {
                event.preventDefault()
                setOverTarget(null)
                const task = currentTasks.find(item => item.id === dragged)
                if (task && !task.archivedAt && !pending) {
                  const target = pickDropStatus(task, col)
                  if (target && target.id !== task.statusId) changeStatus(task, target.id)
                }
                setDragged(null)
              }}
            >
              {!hideHeader && (
                <div className="kanban-heading">
                  <span className="kanban-heading-dot" style={{ background: headingColor }} />
                  <strong className="kanban-heading-title">{col.name}</strong>
                  <span
                    className={'kanban-heading-count' + (overWip ? ' wip-over' : '')}
                    title={overWip ? `WIP limit (${col.wipLimit}) exceeded` : col.wipLimit ? `WIP limit: ${col.wipLimit}` : undefined}
                  >
                    {col.wipLimit ? `${allColumnCount}/${col.wipLimit}` : allColumnCount}
                  </span>
                  {onColumnAdd && (
                    <button
                      type="button"
                      className="icon kanban-heading-add"
                      aria-label={'Add issue to ' + col.name}
                      title={'Add issue to ' + col.name}
                      onClick={() => onColumnAdd(col.primaryStatusId)}
                    >
                      <Plus size={14} />
                    </button>
                  )}
                </div>
              )}

              <div className="kanban-cards">
                {cards.map(task => {
                  const isOverdue = Boolean(today && task.dueDate && !task.status.isComplete && task.dueDate < today)
                  return (
                    <article
                      key={task.id}
                      className="kanban-card"
                      draggable={canChange(task) && !pending}
                      onDragStart={event => {
                        event.dataTransfer.setData('text/plain', task.id)
                        setDragged(task.id)
                      }}
                      onDragEnd={() => {
                        setDragged(null)
                        setOverTarget(null)
                      }}
                    >
                      <div className="row" style={{ gap: 6 }}>
                        <div className="actions" style={{ gap: 6 }}>
                          <IssueTypeIcon type={task.issueType} size={13} />
                          <span className="issue-key-chip">{task.issueKey}</span>
                        </div>
                        <div className="actions" style={{ gap: 4 }}>
                          {col.statuses.length > 1 && (
                            <span
                              className="pill"
                              style={{
                                minHeight: 19,
                                padding: '0 7px',
                                fontSize: 10.5,
                                borderColor: `color-mix(in srgb, ${task.status.color} 30%, transparent)`,
                                background: `color-mix(in srgb, ${task.status.color} 10%, white)`,
                                color: `color-mix(in srgb, ${task.status.color} 70%, #0f172a)`,
                              }}
                            >
                              {task.status.name}
                            </span>
                          )}
                          {task.resolution && (
                            <span className="pill" style={{ minHeight: 19, padding: '0 7px', fontSize: 10.5 }}>
                              {titleCase(task.resolution.replace(/_/g, ' '))}
                            </span>
                          )}
                          {task.linkedProjects?.map(({ project: lp }) =>
                            openProject ? (
                              <button
                                key={lp.id}
                                type="button"
                                className="pill"
                                style={{ minHeight: 19, padding: '0 7px', fontSize: 10.5 }}
                                onClick={() => openProject(lp.id)}
                                title={`Linked project: ${lp.name}`}
                              >
                                <span className="pill-dot" style={{ background: lp.color }} />
                                +{lp.key}
                              </button>
                            ) : (
                              <span key={lp.id} className="pill" style={{ minHeight: 19, padding: '0 7px', fontSize: 10.5 }}>
                                <span className="pill-dot" style={{ background: lp.color }} />
                                +{lp.key}
                              </span>
                            ),
                          )}
                        </div>
                      </div>

                      <button className="task-name kanban-card-title" onClick={() => openTask(task.issueKey)}>
                        {task.title}
                      </button>

                      {(task.epic || task.parent || task.release || task.sprint || task.team) && (
                        <div className="task-meta" style={{ marginTop: 0 }}>
                          {task.team && (
                            <span className="pill" style={{ minHeight: 19, padding: '0 7px', fontSize: 10.5 }} title={`Team: ${task.team.name}`}>
                              <span className="pill-dot" style={{ background: task.team.color }} />
                              {task.team.key}
                            </span>
                          )}
                          {task.epic && (
                            <button type="button" className="epic-pill" onClick={() => openTask(task.epic!.issueKey)}>
                              <IssueTypeIcon type="EPIC" size={11} />
                              {task.epic.issueKey} · {task.epic.title}
                            </button>
                          )}
                          {task.parent && (
                            <button type="button" className="epic-pill" onClick={() => openTask(task.parent!.issueKey)}>
                              ↑ {task.parent.issueKey}
                            </button>
                          )}
                          {task.release && (
                            <span className={'release-pill' + (task.release.status === 'RELEASED' ? ' released' : '')}>
                              <Rocket size={10} /> {task.release.name}
                            </span>
                          )}
                        </div>
                      )}

                      <div className="kanban-card-foot">
                        <div className="actions" style={{ gap: 8 }}>
                          <PriorityFlag priority={task.priority} />
                          {task.dueDate && (
                            <span className={isOverdue ? 'overdue' : 'muted'} style={{ fontSize: 11.5 }}>
                              {readableDate(task.dueDate)}
                            </span>
                          )}
                        </div>
                        <div className="actions" style={{ gap: 8 }}>
                          <div className="actions" style={{ gap: 7, color: 'var(--ink-3)', fontSize: 11 }}>
                            {!!task._count.epicChildren && (
                              <span className="actions" style={{ gap: 3 }} title="Child issues"><Layers size={12} /> {task._count.epicChildren}</span>
                            )}
                            {!!task._count.subtasks && (
                              <span className="actions" style={{ gap: 3 }} title="Subtasks"><GitBranch size={12} /> {task._count.subtasks}</span>
                            )}
                            {!!task.actualMinutes && (
                              <span className="actions" style={{ gap: 3 }} title="Logged time"><Clock size={12} /> {formatDuration(task.actualMinutes)}</span>
                            )}
                            {!!task._count.comments && (
                              <span className="actions" style={{ gap: 3 }}><MessageSquare size={12} /> {task._count.comments}</span>
                            )}
                            {!!task._count.files && (
                              <span className="actions" style={{ gap: 3 }}><Paperclip size={12} /> {task._count.files}</span>
                            )}
                          </div>
                          {task.assignee && <Avatar name={task.assignee.name} size={22} />}
                        </div>
                      </div>
                    </article>
                  )
                })}
                {!cards.length && <p className="muted kanban-empty">Drop issues here</p>}
              </div>
            </section>
          )
        })}
      </div>
    )
  }

  if (swimlaneMode === 'NONE') {
    return renderColumnsGrid(currentTasks, 'all', false)
  }

  const lanes = buildSwimlanes(currentTasks, swimlaneMode)
  if (!lanes.length) {
    return renderColumnsGrid([], 'empty', false)
  }

  return (
    <div className="stack" style={{ gap: 14 }}>
      {lanes.map((lane, laneIdx) => {
        const collapsed = Boolean(collapsedLanes[lane.id])
        return (
          <div key={lane.id} className="kanban-swimlane">
            <button
              type="button"
              className="kanban-swimlane-head"
              onClick={() => setCollapsedLanes(prev => ({ ...prev, [lane.id]: !prev[lane.id] }))}
            >
              {collapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
              {lane.avatarName && <Avatar name={lane.avatarName} size={20} />}
              {lane.color && <span className="pill-dot" style={{ background: lane.color }} />}
              <strong>{lane.label}</strong>
              <span className="kanban-heading-count">{lane.tasks.length}</span>
            </button>
            {!collapsed && renderColumnsGrid(lane.tasks, lane.id, laneIdx > 0)}
          </div>
        )
      })}
    </div>
  )
}
