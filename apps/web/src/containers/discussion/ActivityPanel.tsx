import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Empty, Feedback } from '../../components/common/Feedback'
import { listActivity } from '../../services/discussion/discussion.api'
import { type Workspace } from '../../types/workspace'
import { titleCase, when } from '../../utils/format'

const eventLabels: Record<string, string> = {
  'task.created': 'created this task', 'task.imported': 'imported this task', 'task.templated': 'created this task from a template',
  'task.recurred': 'created this recurring task', 'task.completed': 'completed this task', 'task.updated': 'updated this task', 'task.archived': 'archived this task', 'task.restored': 'restored this task',
  'workflow.updated': 'updated the workflow for this task', 'list.added': 'added this task to a list', 'list.removed': 'removed this task from a list', 'list.reordered': 'reordered this task in a list',
  'comment.added': 'posted a comment', 'comment.edited': 'edited a comment', 'comment.deleted': 'deleted a comment',
  'file.added': 'attached a file', 'file.removed': 'removed a file', 'subtask.added': 'added a subtask', 'subtask.updated': 'updated a subtask',
  'dependency.added': 'added a dependency', 'dependency.removed': 'removed a dependency', 'watcher.added': 'started watching this task',
  'watcher.removed': 'stopped watching this task', 'recurrence.updated': 'updated recurrence', 'recurrence.removed': 'removed recurrence',
  'recurrence.generated': 'generated a recurring task', 'reminder.added': 'set a reminder', 'reminder.removed': 'removed a reminder',
}
const activityFields: Record<string, string> = {
  statusId: 'Status',
  dueDate: 'Due date',
  startDate: 'Start date',
  creatorId: 'Reporter',
  assigneeId: 'Assignee',
  projectId: 'Project',
  linkedProjects: 'Linked projects',
  estimatedMinutes: 'Estimated time',
  actualMinutes: 'Actual time',
  draft: 'Draft',
}

export function ActivityPanel({ id, data }: { id: string; data: Workspace }) {
  const [offset, setOffset] = useState(0)
  const query = useQuery({ queryKey: ['activity', id, offset], queryFn: () => listActivity(id, offset) })
  function display(field: string, value: unknown) {
    if (field === 'assigneeId' || field === 'creatorId') {
      return data.users.find(user => user.id === value)?.name ?? 'Unassigned'
    }
    if (field === 'projectId') {
      const p = data.projects.find(project => project.id === value)
      return p ? `${p.key} · ${p.name}` : String(value || 'None')
    }
    if (field === 'linkedProjects' && Array.isArray(value)) {
      return value.map(pid => data.projects.find(project => project.id === pid)?.key ?? String(pid)).join(', ') || 'None'
    }
    return Array.isArray(value) ? value.join(', ') || 'None' : value === null || value === '' ? 'None' : String(value)
  }
  return <section className="stack">
    <Feedback value={query.error?.message} />
    {query.isPending && <p>Loading activity…</p>}
    {query.data?.items.length === 0 && <Empty>No activity yet.</Empty>}
    <ol className="timeline">{query.data?.items.map(event => {
      const changes = Array.isArray(event.details.changes) ? event.details.changes as { field: string; from: unknown; to: unknown }[] : []
      return <li key={event.id}><div><strong>{event.actor?.name ?? 'Task Workspace'}</strong> {eventLabels[event.type] ?? event.type.replace('.', ' ')}
        {typeof event.details.fileName === 'string' && <> · {event.details.fileName}</>}
      </div><small>{when(event.createdAt, data.actor.timezone)}</small>
        {!!changes.length && <ul>{changes.map(change => <li key={change.field}>
          {activityFields[change.field] ?? titleCase(change.field)}{change.field === 'description' ? ' updated' : ` · ${display(change.field, change.from)} → ${display(change.field, change.to)}`}
        </li>)}</ul>}
        {typeof event.details.from === 'string' && typeof event.details.to === 'string' && <p>{event.details.from} → {event.details.to}</p>}
      </li>
    })}</ol>
    {(offset > 0 || query.data?.next != null) && <div className="actions"><button disabled={!offset} onClick={() => setOffset(offset - 50)}>Previous</button>
      <button disabled={query.data?.next == null} onClick={() => setOffset(query.data?.next ?? offset)}>Next</button></div>}
  </section>
}
