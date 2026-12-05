import { ArrowRight } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import type { Task } from '../../types/tasks'
import type { Status, WorkflowTransitionDef, Workspace } from '../../types/workspace'
import { Dialog } from '../common/Dialog'
import { Feedback } from '../common/Feedback'
import { StatusBadge } from '../common/StatusBadge'
import { DatePicker } from '../ui/DatePicker'
import { SelectField } from '../ui/SelectField'

const resolutionOptions = [
  { value: 'FIXED', label: 'Fixed' },
  { value: 'DONE', label: 'Done' },
  { value: 'WONT_DO', label: 'Won’t Do' },
  { value: 'DUPLICATE', label: 'Duplicate' },
  { value: 'CANNOT_REPRODUCE', label: 'Cannot Reproduce' },
]

export function TransitionDialog({
  task,
  toStatus,
  transition,
  data,
  pending,
  error,
  onCancel,
  onConfirm,
}: {
  task: Task
  toStatus: Status
  transition?: WorkflowTransitionDef
  data: Workspace
  pending: boolean
  error?: string
  onCancel: () => void
  onConfirm: (patch: {
    statusId: string
    assigneeId?: string | null
    dueDate?: string | null
    estimatedMinutes?: number | null
    resolution?: string | null
    transitionComment?: string
  }) => void
}) {
  const needsAssignee = Boolean(transition?.requireAssignee && !task.assigneeId)
  const needsDueDate = Boolean(transition?.requireDueDate && !task.dueDate)
  const needsEstimate = Boolean(transition?.requireEstimate && (!task.estimatedMinutes || task.estimatedMinutes <= 0))
  const needsResolution = Boolean(transition?.requireResolution && toStatus.isComplete)

  const [assigneeId, setAssigneeId] = useState(task.assigneeId ?? '')
  const [dueDate, setDueDate] = useState(task.dueDate ? task.dueDate.slice(0, 10) : '')
  const [estimatedMinutes, setEstimatedMinutes] = useState(
    task.estimatedMinutes && task.estimatedMinutes > 0 ? String(task.estimatedMinutes) : '',
  )
  const [resolution, setResolution] = useState(task.resolution ?? (needsResolution ? 'FIXED' : ''))
  const [comment, setComment] = useState('')

  const missingRequired =
    (needsAssignee && !assigneeId) ||
    (needsDueDate && !dueDate) ||
    (needsEstimate && (!estimatedMinutes || Number(estimatedMinutes) <= 0)) ||
    (needsResolution && !resolution)

  function submit(event: FormEvent) {
    event.preventDefault()
    if (missingRequired) return
    onConfirm({
      statusId: toStatus.id,
      ...(needsAssignee ? { assigneeId } : {}),
      ...(needsDueDate ? { dueDate } : {}),
      ...(needsEstimate ? { estimatedMinutes: Number(estimatedMinutes) } : {}),
      ...(needsResolution ? { resolution } : {}),
      ...(comment.trim() ? { transitionComment: comment.trim() } : {}),
    })
  }

  return (
    <Dialog title={transition?.name ? `${transition.name} — ${task.issueKey}` : `Transition ${task.issueKey}`} close={onCancel}>
      <form className="stack" onSubmit={submit}>
        <div className="actions" style={{ gap: 8 }}>
          <StatusBadge status={task.status} />
          <ArrowRight size={14} className="muted" />
          <StatusBadge status={toStatus} />
        </div>

        <Feedback value={error} />

        {needsAssignee && (
          <label>
            Assignee (required)
            <SelectField
              ariaLabel="Required assignee"
              value={assigneeId}
              placeholder="Choose assignee"
              options={data.users.map(u => ({ value: u.id, label: u.name }))}
              onChange={setAssigneeId}
            />
          </label>
        )}

        {needsDueDate && (
          <label>
            Due date (required)
            <DatePicker value={dueDate} onChange={setDueDate} placeholder="Select due date" />
          </label>
        )}

        {needsEstimate && (
          <label>
            Estimated minutes (required)
            <input
              type="number"
              min={1}
              value={estimatedMinutes}
              onChange={e => setEstimatedMinutes(e.target.value)}
              placeholder="e.g. 60"
              required
            />
          </label>
        )}

        {needsResolution && (
          <label>
            Resolution (required)
            <SelectField
              ariaLabel="Issue resolution"
              value={resolution}
              options={resolutionOptions}
              onChange={setResolution}
            />
          </label>
        )}

        <label>
          Transition comment {transition?.promptComment ? '(recommended)' : '(optional)'}
          <textarea
            rows={3}
            value={comment}
            onChange={e => setComment(e.target.value)}
            placeholder="Add context for QA, reviewers, or team members..."
          />
        </label>

        <div className="actions">
          <button type="button" onClick={onCancel} disabled={pending}>Cancel</button>
          <button className="primary" disabled={pending || missingRequired}>
            Move to {toStatus.name}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
