import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Dialog } from '../../components/common/Dialog'
import { Empty, Feedback } from '../../components/common/Feedback'
import { IssueTypeIcon } from '../../components/common/IssueTypeBadge'
import { useAction } from '../../hooks/useAction'
import { findTasks, updateTask } from '../../services/tasks/tasks.api'
import { type Project } from '../../types/workspace'

export function AddExistingTasksDialog({ project, close }: { project: Project; close: () => void }) {
  const [q, setQ] = useState('')
  const action = useAction()
  const tasks = useQuery({ queryKey: ['existing', q], queryFn: () => findTasks(q) })
  const candidates = (tasks.data?.items ?? []).filter(
    task => task.projectId !== project.id && task.issueType !== 'SUBTASK',
  )
  return (
    <Dialog title={`Move existing issue to ${project.key}`} close={close}>
      <div className="stack">
        <label>
          Find an issue
          <input type="search" value={q} onChange={event => setQ(event.target.value)} placeholder="Search by key or title…" autoFocus />
        </label>
        <Feedback value={action.feedback || tasks.error?.message} />
        {candidates.map(task => (
          <div key={task.id} className="row item">
            <div className="actions grow" style={{ minWidth: 0 }}>
              <IssueTypeIcon type={task.issueType} size={14} />
              <span className="muted" style={{ fontSize: 12 }}>{task.issueKey}</span>
              <span className="grow" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{task.title}</span>
            </div>
            <button
              disabled={action.pending}
              onClick={() => void action.run(() => updateTask(task.id, { version: task.version, projectId: project.id }), `Moved to ${project.name}.`)}
            >
              Move here
            </button>
          </div>
        ))}
        {!tasks.isPending && !candidates.length && <Empty>No matching issues in other projects.</Empty>}
      </div>
    </Dialog>
  )
}
