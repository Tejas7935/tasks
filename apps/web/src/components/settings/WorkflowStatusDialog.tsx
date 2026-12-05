import { useQuery } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { issueTypeLabels, issueTypes } from '../../constants/task'
import { useAction } from '../../hooks/useAction'
import { getStatusImpact, saveStatus } from '../../services/workspace/workflow.api'
import { type IssueType } from '../../types/tasks'
import { type Status, type StatusCategory, type Workspace } from '../../types/workspace'
import { Dialog } from '../common/Dialog'
import { Feedback } from '../common/Feedback'
import { IssueTypeIcon } from '../common/IssueTypeBadge'
import { SelectField } from '../ui/SelectField'

const categoryOptions: { value: StatusCategory; label: string; color: string }[] = [
  { value: 'TODO', label: 'To Do', color: '#64748b' },
  { value: 'IN_PROGRESS', label: 'In Progress', color: '#3361ff' },
  { value: 'DONE', label: 'Done', color: '#16a34a' },
]

export function WorkflowStatusDialog({
  status,
  workflowId,
  workflowStatuses,
  data,
  close,
}: {
  status?: Status
  workflowId?: string
  workflowStatuses?: Status[]
  data: Workspace
  close: () => void
}) {
  const action = useAction()
  const scopedStatuses = workflowStatuses ?? data.statuses
  const [complete, setComplete] = useState(status?.isComplete ?? false)
  const [category, setCategory] = useState<StatusCategory>(
    status?.category ?? (status?.isComplete ? 'DONE' : 'TODO'),
  )
  const [allowedTypes, setAllowedTypes] = useState<IssueType[]>(
    status?.allowedTypes?.length ? status.allowedTypes : [...issueTypes],
  )
  const [confirmed, setConfirmed] = useState(false)
  const [archive, setArchive] = useState(false)
  const [replacementId, setReplacementId] = useState('')
  const impact = useQuery({ queryKey: ['status-impact', status?.id], queryFn: () => getStatusImpact(status!.id), enabled: !!status })
  const affected = impact.data?.affected ?? 0
  const needsConfirmation = !!status && (archive || status.isComplete !== complete) && affected > 0

  function toggleType(type: IssueType) {
    setAllowedTypes(prev => {
      if (prev.includes(type)) {
        return prev.length > 1 ? prev.filter(item => item !== type) : prev
      }
      return [...prev, type]
    })
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    const result = await action.run(() => saveStatus(status?.id, {
      name: values.get('name'),
      color: values.get('color'),
      category,
      isComplete: complete,
      allowedTypes,
      ...(status ? {} : workflowId ? { workflowId } : {}),
      replacementId: archive ? replacementId : undefined,
      confirm: confirmed,
    }))
    if (result) close()
  }

  return <Dialog title={status ? 'Edit status' : 'New status'} close={close}>
    <form className="stack" onSubmit={submit}>
      <label>Status name<input name="name" required defaultValue={status?.name} autoFocus /></label>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <label>
          Category
          <SelectField
            ariaLabel="Status category"
            value={category}
            options={categoryOptions}
            onChange={value => {
              const next = value as StatusCategory
              setCategory(next)
              if (next === 'DONE' && !complete) {
                setComplete(true)
                setConfirmed(false)
              } else if (next !== 'DONE' && complete) {
                setComplete(false)
                setConfirmed(false)
              }
            }}
          />
        </label>
        <label>Color<input name="color" type="color" defaultValue={status?.color ?? '#3361ff'} /></label>
      </div>
      <div className="stack" style={{ gap: 6 }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-2)' }}>Enabled for issue types</span>
        <div className="chip-bar">
          {issueTypes.map(type => {
            const active = allowedTypes.includes(type)
            return (
              <button
                key={type}
                type="button"
                className={'filter-chip blue' + (active ? ' active' : '')}
                aria-pressed={active}
                onClick={() => toggleType(type)}
              >
                <IssueTypeIcon type={type} size={13} />
                {issueTypeLabels[type]}
              </button>
            )
          })}
        </div>
      </div>
      <label className="check">
        <input
          type="checkbox"
          checked={complete}
          onChange={event => {
            const checked = event.target.checked
            setComplete(checked)
            setCategory(prev => (checked ? 'DONE' : prev === 'DONE' ? 'IN_PROGRESS' : prev))
            setConfirmed(false)
          }}
        />
        Counts as complete
      </label>
      {status && scopedStatuses.length > 1 && <label className="check"><input type="checkbox" checked={archive} onChange={event => { setArchive(event.target.checked); setConfirmed(false) }} />Archive this status</label>}
      {archive && (
        <label>
          Replacement status
          <SelectField
            name="replacement"
            ariaLabel="Replacement status"
            value={replacementId}
            placeholder="Choose replacement"
            options={scopedStatuses
              .filter(item => item.id !== status?.id)
              .map(item => ({ value: item.id, label: item.name, color: item.color }))}
            onChange={setReplacementId}
          />
        </label>
      )}
      {needsConfirmation && <label className="check"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />Apply to {affected} {affected === 1 ? 'issue' : 'issues'}</label>}
      <Feedback value={action.feedback || impact.error?.message} />
      <div className="actions"><button className={archive ? 'danger' : 'primary'} disabled={action.pending || (archive && !replacementId) || (needsConfirmation && !confirmed) || (!!status && (archive || status.isComplete !== complete) && !impact.data)}>
        {archive ? 'Archive status' : status ? 'Save status' : 'Create status'}
      </button></div>
    </form>
  </Dialog>
}
