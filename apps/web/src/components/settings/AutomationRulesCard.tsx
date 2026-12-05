import { Plus, Trash2, Zap } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { priorities } from '../../constants/task'
import { useAction } from '../../hooks/useAction'
import { createAutomation, deleteAutomation, updateAutomation } from '../../services/workspace/workflow.api'
import type { AutomationActionType, AutomationTriggerType, Workspace } from '../../types/workspace'
import { titleCase } from '../../utils/format'
import { Feedback } from '../common/Feedback'
import { SelectField } from '../ui/SelectField'

const triggerLabels: Record<AutomationTriggerType, string> = {
  TASK_CREATED: 'When issue is created',
  STATUS_CHANGED: 'When status changes',
}

const actionLabels: Record<AutomationActionType, string> = {
  ASSIGN_TEAM_LEAD: 'Assign to team lead',
  SET_PRIORITY: 'Set priority',
  ADD_TAG: 'Add label / tag',
  AUTO_CLOSE_PARENT: 'Auto-close parent when all subtasks finish',
  WEBHOOK: 'Send HTTP POST webhook',
}

export function AutomationRulesCard({ data }: { data: Workspace }) {
  const action = useAction()
  const rules = data.automations ?? []
  const allStatuses = data.workflows?.length
    ? data.workflows.flatMap(wf => wf.statuses.map(s => ({ ...s, wfName: wf.name })))
    : data.statuses.map(s => ({ ...s, wfName: 'Default Workflow' }))

  const [showCreate, setShowCreate] = useState(false)
  const [name, setName] = useState('')
  const [projectId, setProjectId] = useState('')
  const [triggerType, setTriggerType] = useState<AutomationTriggerType>('STATUS_CHANGED')
  const [triggerStatusId, setTriggerStatusId] = useState('')
  const [actionType, setActionType] = useState<AutomationActionType>('AUTO_CLOSE_PARENT')
  const [priority, setPriority] = useState<'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'>('HIGH')
  const [tag, setTag] = useState('')
  const [webhookUrl, setWebhookUrl] = useState('')

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!name.trim()) return
    const ok = await action.run(
      () =>
        createAutomation({
          name: name.trim(),
          projectId: projectId || null,
          enabled: true,
          triggerType,
          triggerStatusId: triggerType === 'STATUS_CHANGED' && triggerStatusId ? triggerStatusId : null,
          actionType,
          actionConfig: {
            ...(actionType === 'SET_PRIORITY' ? { priority } : {}),
            ...(actionType === 'ADD_TAG' && tag.trim() ? { tag: tag.trim() } : {}),
            ...(actionType === 'WEBHOOK' && webhookUrl.trim() ? { webhookUrl: webhookUrl.trim() } : {}),
          },
        }),
      'Automation rule created.',
    )
    if (ok) {
      setShowCreate(false)
      setName('')
      setTag('')
      setWebhookUrl('')
    }
  }

  return (
    <section className="card panel stack" style={{ gridColumn: '1 / -1' }}>
      <div className="row">
        <div className="section-title">
          <Zap size={18} />
          <h2>Automation rules</h2>
        </div>
        <button type="button" className="primary" onClick={() => setShowCreate(v => !v)}>
          <Plus size={15} /> {showCreate ? 'Close' : 'New rule'}
        </button>
      </div>
      <p className="muted">Automatically trigger actions when issues are created or change status.</p>
      <Feedback value={action.feedback} />

      {showCreate && (
        <form
          className="stack"
          style={{ padding: 14, borderRadius: 10, border: '1px solid var(--line)', background: 'var(--bg-subtle, #f8fafc)' }}
          onSubmit={submit}
        >
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
            <label>
              Rule name
              <input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Auto-close finished stories" required autoFocus />
            </label>
            <label>
              Project scope
              <SelectField
                ariaLabel="Automation project scope"
                value={projectId}
                options={[
                  { value: '', label: 'All projects (Workspace-wide)' },
                  ...data.projects.filter(p => !p.archivedAt).map(p => ({ value: p.id, label: `${p.key} · ${p.name}`, color: p.color })),
                ]}
                onChange={setProjectId}
              />
            </label>
            <label>
              Trigger event
              <SelectField
                ariaLabel="Automation trigger"
                value={triggerType}
                options={[
                  { value: 'STATUS_CHANGED', label: triggerLabels.STATUS_CHANGED },
                  { value: 'TASK_CREATED', label: triggerLabels.TASK_CREATED },
                ]}
                onChange={value => setTriggerType(value as AutomationTriggerType)}
              />
            </label>
            {triggerType === 'STATUS_CHANGED' && (
              <label>
                Target status (optional)
                <SelectField
                  ariaLabel="Trigger target status"
                  value={triggerStatusId}
                  options={[
                    { value: '', label: 'Any status change' },
                    ...allStatuses.map(s => ({ value: s.id, label: `${s.name} (${s.wfName})`, color: s.color })),
                  ]}
                  onChange={setTriggerStatusId}
                />
              </label>
            )}
            <label>
              Action to run
              <SelectField
                ariaLabel="Automation action"
                value={actionType}
                options={[
                  { value: 'AUTO_CLOSE_PARENT', label: actionLabels.AUTO_CLOSE_PARENT },
                  { value: 'ASSIGN_TEAM_LEAD', label: actionLabels.ASSIGN_TEAM_LEAD },
                  { value: 'SET_PRIORITY', label: actionLabels.SET_PRIORITY },
                  { value: 'ADD_TAG', label: actionLabels.ADD_TAG },
                  { value: 'WEBHOOK', label: actionLabels.WEBHOOK },
                ]}
                onChange={value => setActionType(value as AutomationActionType)}
              />
            </label>
            {actionType === 'SET_PRIORITY' && (
              <label>
                Priority value
                <SelectField
                  ariaLabel="Priority value"
                  value={priority}
                  options={priorities.map(k => ({ value: k, label: titleCase(k) }))}
                  onChange={v => setPriority(v as 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL')}
                />
              </label>
            )}
            {actionType === 'ADD_TAG' && (
              <label>
                Tag to apply
                <input value={tag} onChange={e => setTag(e.target.value)} placeholder="e.g. needs-triage" required />
              </label>
            )}
            {actionType === 'WEBHOOK' && (
              <label>
                Webhook URL
                <input type="url" value={webhookUrl} onChange={e => setWebhookUrl(e.target.value)} placeholder="https://example.com/hook" required />
              </label>
            )}
          </div>
          <div className="actions">
            <button type="button" onClick={() => setShowCreate(false)}>Cancel</button>
            <button className="primary" disabled={action.pending || !name.trim()}>Create rule</button>
          </div>
        </form>
      )}

      {rules.length === 0 ? (
        <div className="item muted">No automation rules yet. Add a rule to automate triage, parent rollups, or webhooks.</div>
      ) : (
        rules.map(rule => {
          const project = rule.projectId ? data.projects.find(p => p.id === rule.projectId) : null
          const targetStatus = rule.triggerStatusId ? allStatuses.find(s => s.id === rule.triggerStatusId) : null
          return (
            <div className="row item" key={rule.id}>
              <div className="stack" style={{ gap: 4 }}>
                <div className="actions" style={{ flexWrap: 'wrap' }}>
                  <label className="check" style={{ margin: 0 }}>
                    <input
                      type="checkbox"
                      checked={rule.enabled}
                      disabled={action.pending}
                      onChange={e =>
                        void action.run(
                          () => updateAutomation(rule.id, { enabled: e.target.checked }),
                          e.target.checked ? 'Automation enabled.' : 'Automation paused.',
                        )
                      }
                    />
                    <strong>{rule.name}</strong>
                  </label>
                  <span className="pill">{project ? `${project.key} · ${project.name}` : 'All projects'}</span>
                  {!rule.enabled && <span className="pill">Paused</span>}
                </div>
                <span className="muted" style={{ fontSize: 12 }}>
                  {triggerLabels[rule.triggerType]}
                  {targetStatus ? ` → ${targetStatus.name}` : ''}
                  {' · '}
                  {actionLabels[rule.actionType]}
                  {rule.actionType === 'ADD_TAG' && rule.actionConfig.tag ? ` (${rule.actionConfig.tag})` : ''}
                  {rule.actionType === 'SET_PRIORITY' && rule.actionConfig.priority ? ` (${titleCase(rule.actionConfig.priority)})` : ''}
                  {rule.actionType === 'WEBHOOK' && rule.actionConfig.webhookUrl ? ` (${rule.actionConfig.webhookUrl})` : ''}
                </span>
              </div>
              <button
                type="button"
                className="icon"
                aria-label={`Delete rule ${rule.name}`}
                disabled={action.pending}
                onClick={() => void action.run(() => deleteAutomation(rule.id), 'Automation deleted.')}
              >
                <Trash2 size={14} />
              </button>
            </div>
          )
        })
      )}
    </section>
  )
}
