import { ArrowDown, ArrowUp, Clock, GitBranch, Layers, MessageSquare, Paperclip, Plus, Rocket } from 'lucide-react'
import { useState, type Dispatch, type SetStateAction } from 'react'
import { allowedStatusesFor, priorities } from '../../constants/task'
import { type Priority, type Task } from '../../types/tasks'
import { type Person, type Status } from '../../types/workspace'
import { formatDuration, readableDate, titleCase } from '../../utils/format'
import { Avatar } from '../common/Avatar'
import { IssueTypeIcon } from '../common/IssueTypeBadge'
import { PriorityFlag } from '../common/PriorityFlag'
import { StatusBadge } from '../common/StatusBadge'
import { DatePicker } from '../ui/DatePicker'
import { SelectField } from '../ui/SelectField'

export function TaskTable({
  currentTasks,
  selected,
  setSelected,
  statuses,
  users,
  today,
  canOrder,
  pending,
  openTask,
  openProject,
  canChange,
  canTransition,
  getAllowedStatuses,
  changeStatus,
  changePriority,
  changeAssignee,
  changeDueDate,
  renameTask,
  quickCreate,
  reorder,
}: {
  currentTasks: Task[]
  selected: string[]
  setSelected: Dispatch<SetStateAction<string[]>>
  statuses: Status[]
  users?: Person[]
  today: string
  canOrder: boolean
  pending: boolean
  openTask: (id: string) => void
  openProject?: (id: string) => void
  canChange: (task: Task) => boolean
  canTransition?: (task: Task) => boolean
  getAllowedStatuses?: (task: Task) => Status[]
  changeStatus: (task: Task, statusId: string) => void
  changePriority: (task: Task, priority: Priority) => void
  changeAssignee?: (task: Task, assigneeId: string | null) => void
  changeDueDate?: (task: Task, dueDate: string | null) => void
  renameTask?: (task: Task, title: string) => void
  quickCreate?: (title: string) => Promise<boolean>
  reorder: (taskId: string, anchorId: string, direction: 'before' | 'after') => void
}) {
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [quickTitle, setQuickTitle] = useState('')
  const [draggedId, setDraggedId] = useState<string | null>(null)

  async function handleQuickAdd() {
    const trimmed = quickTitle.trim()
    if (!trimmed || !quickCreate) return
    const ok = await quickCreate(trimmed)
    if (ok) setQuickTitle('')
  }

  function commitRename(task: Task) {
    const trimmed = editTitle.trim()
    setEditingId(null)
    if (trimmed && trimmed !== task.title && renameTask) renameTask(task, trimmed)
  }

  const priorityOptions = priorities.map(p => ({ value: p, label: titleCase(p) }))
  const userOptions = (users ?? []).map(u => ({ value: u.id, label: u.name, sublabel: u.email, avatarName: u.name }))

  return (
    <div className="table-wrap" tabIndex={0} role="region" aria-label="Issues table">
      <table>
        <thead>
          <tr>
            <th style={{ width: 38 }}>
              <input
                type="checkbox"
                aria-label="Select all visible issues"
                checked={!!currentTasks.length && currentTasks.every(task => selected.includes(task.id))}
                onChange={event => setSelected(event.target.checked ? currentTasks.map(task => task.id) : [])}
              />
            </th>
            <th scope="col">Issue</th>
            <th scope="col">Status</th>
            <th scope="col">Priority</th>
            <th scope="col">Due date</th>
            <th scope="col">Assignee</th>
            {canOrder && <th scope="col">Order</th>}
          </tr>
        </thead>
        <tbody>
          {currentTasks.map((task, index) => {
            const writable = canChange(task)
            const transitionable = canTransition ? canTransition(task) : writable
            const isSelected = selected.includes(task.id)
            const isOverdue = Boolean(task.dueDate && !task.status.isComplete && task.dueDate < today)
            const allowedForRow = getAllowedStatuses
              ? getAllowedStatuses(task)
              : allowedStatusesFor(statuses, task.issueType)
            const rowStatusOptions = allowedForRow.map(s => ({
              value: s.id,
              label: s.name,
              color: s.color,
            }))
            return (
              <tr
                key={task.id}
                className={isSelected ? 'row-selected' : undefined}
                draggable={canOrder && writable}
                onDragStart={() => setDraggedId(task.id)}
                onDragEnd={() => setDraggedId(null)}
                onDragOver={event => {
                  if (canOrder && draggedId && draggedId !== task.id) event.preventDefault()
                }}
                onDrop={event => {
                  event.preventDefault()
                  if (canOrder && draggedId && draggedId !== task.id) {
                    reorder(draggedId, task.id, 'before')
                  }
                  setDraggedId(null)
                }}
              >
                <td>
                  <input
                    type="checkbox"
                    aria-label={'Select ' + task.title}
                    checked={isSelected}
                    onChange={event =>
                      setSelected(previous =>
                        event.target.checked ? [...previous, task.id] : previous.filter(id => id !== task.id),
                      )
                    }
                  />
                </td>
                <th scope="row">
                  {editingId === task.id && renameTask && writable ? (
                    <input
                      className="inline-input"
                      autoFocus
                      value={editTitle}
                      onChange={event => setEditTitle(event.target.value)}
                      onBlur={() => commitRename(task)}
                      onKeyDown={event => {
                        if (event.key === 'Enter') commitRename(task)
                        if (event.key === 'Escape') setEditingId(null)
                      }}
                    />
                  ) : (
                    <div className="actions nowrap" style={{ gap: 7 }}>
                      <span title={task.issueType} style={{ display: 'inline-flex', flex: 'none' }}>
                        <IssueTypeIcon type={task.issueType} size={14} />
                      </span>
                      <span className="issue-key-chip">{task.issueKey}</span>
                      <button
                        className={'task-name' + (task.status.isComplete ? ' done' : '')}
                        onClick={() => openTask(task.issueKey)}
                        onDoubleClick={() => {
                          if (renameTask && writable) {
                            setEditingId(task.id)
                            setEditTitle(task.title)
                          }
                        }}
                        title={renameTask && writable ? 'Click to open · Double-click to rename' : task.title}
                      >
                        {task.title}
                      </button>
                    </div>
                  )}
                  <div className="task-meta">
                    {task.linkedProjects?.map(({ project: lp }) =>
                      openProject ? (
                        <button
                          key={lp.id}
                          type="button"
                          className="pill"
                          style={{ minHeight: 20, padding: '1px 8px', fontSize: 11 }}
                          onClick={() => openProject(lp.id)}
                          title={`Linked project: ${lp.name}`}
                        >
                          <span className="pill-dot" style={{ background: lp.color }} />
                          +{lp.key}
                        </button>
                      ) : (
                        <span key={lp.id} className="pill">
                          <span className="pill-dot" style={{ background: lp.color }} />
                          +{lp.key}
                        </span>
                      ),
                    )}
                    {task.team && (
                      <span className="pill" style={{ minHeight: 20, padding: '1px 7px', fontSize: 11 }} title={`Team: ${task.team.name}`}>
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
                    {task.sprint && (
                      <span className="sprint-pill">{task.sprint.name}</span>
                    )}
                    {task.release && (
                      <span className={'release-pill' + (task.release.status === 'RELEASED' ? ' released' : '')}>
                        <Rocket size={10} /> {task.release.name}
                      </span>
                    )}
                    {task.tags.slice(0, 2).map(tag => (
                      <span className="pill" key={tag}>#{tag}</span>
                    ))}
                    {!!task.actualMinutes && (
                      <span title="Logged time"><Clock size={12} /> {formatDuration(task.actualMinutes)}</span>
                    )}
                    {!!task._count.epicChildren && (
                      <span title="Child issues"><Layers size={12} /> {task._count.epicChildren}</span>
                    )}
                    {!!task._count.subtasks && (
                      <span title="Subtasks"><GitBranch size={12} /> {task._count.subtasks}</span>
                    )}
                    {!!task._count.comments && (
                      <span><MessageSquare size={12} /> {task._count.comments}</span>
                    )}
                    {!!task._count.files && (
                      <span><Paperclip size={12} /> {task._count.files}</span>
                    )}
                  </div>
                </th>
                <td>
                  <SelectField
                    ariaLabel={'Status for ' + task.title}
                    options={rowStatusOptions}
                    value={task.statusId}
                    disabled={pending || !transitionable}
                    onChange={next => changeStatus(task, next)}
                    renderTrigger={<StatusBadge status={task.status} />}
                  />
                </td>
                <td>
                  <SelectField
                    ariaLabel={'Priority for ' + task.title}
                    options={priorityOptions}
                    value={task.priority}
                    disabled={pending || !writable}
                    onChange={next => changePriority(task, next as Priority)}
                    renderTrigger={<PriorityFlag priority={task.priority} />}
                  />
                </td>
                <td className={isOverdue ? 'overdue' : ''}>
                  {changeDueDate && writable ? (
                    <DatePicker
                      variant="inline"
                      ariaLabel={'Due date for ' + task.title}
                      value={task.dueDate ?? ''}
                      disabled={pending}
                      overdue={isOverdue}
                      placeholder="Set date"
                      onChange={next => changeDueDate(task, next || null)}
                    />
                  ) : task.dueDate ? (
                    readableDate(task.dueDate)
                  ) : (
                    '—'
                  )}
                </td>
                <td>
                  {changeAssignee && users && writable ? (
                    <SelectField
                      variant="inline"
                      searchable
                      clearable
                      clearLabel="Unassigned"
                      placeholder="Unassigned"
                      searchPlaceholder="Search teammate…"
                      ariaLabel={'Assignee for ' + task.title}
                      options={userOptions}
                      value={task.assigneeId ?? ''}
                      disabled={pending}
                      onChange={next => changeAssignee(task, next || null)}
                    />
                  ) : task.assignee ? (
                    <div className="actions nowrap" style={{ gap: 7 }}>
                      <Avatar name={task.assignee.name} size={22} />
                      <span>{task.assignee.name}</span>
                    </div>
                  ) : (
                    <span className="muted">Unassigned</span>
                  )}
                </td>
                {canOrder && (
                  <td>
                    <div className="actions nowrap" style={{ gap: 4 }}>
                      <button
                        className="icon"
                        aria-label={'Move ' + task.title + ' up'}
                        disabled={!index || pending}
                        onClick={() => reorder(task.id, currentTasks[index - 1]!.id, 'before')}
                      >
                        <ArrowUp size={14} />
                      </button>
                      <button
                        className="icon"
                        aria-label={'Move ' + task.title + ' down'}
                        disabled={index === currentTasks.length - 1 || pending}
                        onClick={() => reorder(task.id, currentTasks[index + 1]!.id, 'after')}
                      >
                        <ArrowDown size={14} />
                      </button>
                    </div>
                  </td>
                )}
              </tr>
            )
          })}
        </tbody>
      </table>

      {quickCreate && (
        <div className="quick-add-row">
          <Plus size={15} color="var(--ink-3)" />
          <input
            type="text"
            placeholder="Quick add an issue — press Enter to save…"
            value={quickTitle}
            disabled={pending}
            onChange={event => setQuickTitle(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Enter') {
                event.preventDefault()
                void handleQuickAdd()
              }
            }}
          />
          {quickTitle.trim() && (
            <button type="button" className="primary" disabled={pending} onClick={() => void handleQuickAdd()}>
              Add
            </button>
          )}
        </div>
      )}
    </div>
  )
}
