import { ArrowDown, ArrowRight, ArrowUp, GitBranch, Lock, Plus, Settings, ShieldCheck, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { issueTypeLabels, issueTypes } from '../../constants/task'
import { useAction } from '../../hooks/useAction'
import {
  createTransition,
  createWorkflow,
  deleteTransition,
  deleteWorkflow,
  reorderStatuses,
  setDefaultStatus,
  updateTransition,
  updateWorkflow,
} from '../../services/workspace/workflow.api'
import type { Status, StatusCategory, WorkflowDef, WorkflowTransitionDef, Workspace } from '../../types/workspace'
import { Dialog } from '../common/Dialog'
import { Feedback } from '../common/Feedback'
import { IssueTypeIcon } from '../common/IssueTypeBadge'
import { StatusBadge } from '../common/StatusBadge'
import { SelectField } from '../ui/SelectField'
import { WorkflowStatusDialog } from './WorkflowStatusDialog'

const categoryLabels: Record<StatusCategory, string> = {
  TODO: 'To Do',
  IN_PROGRESS: 'In Progress',
  DONE: 'Done',
}

type WorkflowPreset = 'CLONE' | 'SOFTWARE' | 'MARKETING' | 'OPERATIONS'

export function WorkflowManagerCard({ data }: { data: Workspace }) {
  const action = useAction()
  const fallbackWorkflow: WorkflowDef = {
    id: 'default',
    workspaceId: data.workspace.id,
    name: 'Default Workflow',
    description: 'Shared workspace workflow',
    isDefault: true,
    defaultStatusId: data.workspace.defaultStatusId,
    enforceTransitions: false,
    statuses: data.statuses,
    transitions: [],
    _count: { projects: data.projects.length },
  }
  const workflows = data.workflows?.length ? data.workflows : [fallbackWorkflow]
  const [selectedId, setSelectedId] = useState<string>(workflows[0]!.id)
  const activeWorkflow = workflows.find(wf => wf.id === selectedId) ?? workflows[0]!
  const defaultStatusId = activeWorkflow.defaultStatusId ?? data.workspace.defaultStatusId

  const [editStatus, setEditStatus] = useState<Status | 'new' | null>(null)
  const [showCreateWf, setShowCreateWf] = useState(false)
  const [newWfName, setNewWfName] = useState('')
  const [newWfDesc, setNewWfDesc] = useState('')
  const [newWfPreset, setNewWfPreset] = useState<WorkflowPreset>('SOFTWARE')
  const [newWfSourceId, setNewWfSourceId] = useState(workflows[0]!.id)
  const [newWfEnforce, setNewWfEnforce] = useState(false)

  const [editTransition, setEditTransition] = useState<WorkflowTransitionDef | 'new' | null>(null)

  async function moveStatus(index: number, by: number) {
    const ids = activeWorkflow.statuses.map(s => s.id)
    const other = index + by
    if (other < 0 || other >= ids.length) return
    ;[ids[index], ids[other]] = [ids[other]!, ids[index]!]
    await action.run(() => reorderStatuses(ids, activeWorkflow.id === 'default' ? undefined : activeWorkflow.id), 'Workflow order saved.')
  }

  async function submitWorkflow(event: FormEvent) {
    event.preventDefault()
    if (!newWfName.trim()) return
    const created = await action.run(
      () =>
        createWorkflow({
          name: newWfName.trim(),
          description: newWfDesc.trim() || undefined,
          preset: newWfPreset,
          sourceWorkflowId: newWfPreset === 'CLONE' ? newWfSourceId : undefined,
          enforceTransitions: newWfEnforce,
        }),
      'Workflow created.',
    )
    if (created) {
      setSelectedId(created.id)
      setShowCreateWf(false)
      setNewWfName('')
      setNewWfDesc('')
      setNewWfEnforce(false)
    }
  }

  return (
    <>
      <section className="card panel stack" style={{ gridColumn: '1 / -1' }}>
        <div className="row" style={{ flexWrap: 'wrap', gap: 12 }}>
          <div className="section-title">
            <Settings size={18} />
            <h2>Workflows & transition rules</h2>
          </div>
          <div className="actions">
            <button type="button" onClick={() => setShowCreateWf(true)}>
              <Plus size={15} /> New workflow
            </button>
            <button type="button" className="primary" onClick={() => setEditStatus('new')}>
              <Plus size={15} /> New status
            </button>
          </div>
        </div>

        <Feedback value={action.feedback} />

        <div className="chip-bar" style={{ gap: 8 }}>
          {workflows.map(wf => {
            const active = wf.id === activeWorkflow.id
            const projectCount = wf._count?.projects ?? 0
            return (
              <button
                key={wf.id}
                type="button"
                className={'filter-chip blue' + (active ? ' active' : '')}
                onClick={() => setSelectedId(wf.id)}
              >
                <GitBranch size={13} />
                <span>{wf.name}</span>
                {wf.isDefault && <span className="pill" style={{ fontSize: 10, padding: '1px 6px' }}>Default</span>}
                <span style={{ opacity: 0.75, fontSize: 11 }}>({projectCount})</span>
              </button>
            )
          })}
        </div>

        <div
          className="row"
          style={{
            flexWrap: 'wrap',
            gap: 12,
            padding: '10px 12px',
            borderRadius: 10,
            background: 'var(--bg-subtle, #f8fafc)',
            border: '1px solid var(--line-subtle)',
          }}
        >
          <div className="stack" style={{ gap: 2 }}>
            <strong style={{ fontSize: 13.5 }}>{activeWorkflow.name}</strong>
            <span className="muted" style={{ fontSize: 12 }}>
              {activeWorkflow.description || 'Assign workflows per project in Project Settings. Projects without an override use the Default Workflow.'}
            </span>
          </div>
          <div className="actions" style={{ flexWrap: 'wrap' }}>
            <label className="check" style={{ fontSize: 12.5 }}>
              <input
                type="checkbox"
                checked={activeWorkflow.enforceTransitions}
                disabled={action.pending || activeWorkflow.id === 'default'}
                onChange={e =>
                  void action.run(
                    () => updateWorkflow(activeWorkflow.id, { enforceTransitions: e.target.checked }),
                    e.target.checked ? 'Strict workflow transitions enabled.' : 'Any-to-any transitions enabled.',
                  )
                }
              />
              <Lock size={13} />
              Enforce configured transitions only
            </label>
            {!activeWorkflow.isDefault && (activeWorkflow._count?.projects ?? 0) === 0 && (
              <button
                type="button"
                className="danger"
                disabled={action.pending}
                onClick={() =>
                  void action
                    .run(() => deleteWorkflow(activeWorkflow.id), 'Workflow deleted.')
                    .then(ok => {
                      if (ok) setSelectedId(workflows[0]!.id)
                    })
                }
              >
                <Trash2 size={14} /> Delete workflow
              </button>
            )}
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
          <div className="stack">
            <div className="row">
              <strong style={{ fontSize: 13 }}>Statuses ({activeWorkflow.statuses.length})</strong>
              <span className="muted" style={{ fontSize: 11.5 }}>Ordered left-to-right on boards</span>
            </div>

            {activeWorkflow.statuses.map((status, index) => (
              <div className="row item workflow-status" key={status.id}>
                <div className="stack" style={{ gap: 4 }}>
                  <div className="actions" style={{ flexWrap: 'wrap' }}>
                    <StatusBadge status={status} />
                    <span className="pill" style={{ fontSize: 11 }}>
                      {categoryLabels[status.category ?? (status.isComplete ? 'DONE' : 'TODO')]}
                    </span>
                    {status.id === defaultStatusId && <span className="pill">Default</span>}
                  </div>
                  <div className="actions" style={{ gap: 6, flexWrap: 'wrap' }}>
                    {(status.allowedTypes?.length ? status.allowedTypes : issueTypes).map(type => (
                      <span
                        key={type}
                        title={`Enabled for ${issueTypeLabels[type]}`}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 11, color: 'var(--ink-3)' }}
                      >
                        <IssueTypeIcon type={type} size={11} />
                        {issueTypeLabels[type]}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="actions">
                  <button
                    type="button"
                    className="icon"
                    aria-label={'Move ' + status.name + ' up'}
                    disabled={!index || action.pending}
                    onClick={() => void moveStatus(index, -1)}
                  >
                    <ArrowUp size={14} />
                  </button>
                  <button
                    type="button"
                    className="icon"
                    aria-label={'Move ' + status.name + ' down'}
                    disabled={index === activeWorkflow.statuses.length - 1 || action.pending}
                    onClick={() => void moveStatus(index, 1)}
                  >
                    <ArrowDown size={14} />
                  </button>
                  <button type="button" onClick={() => setEditStatus(status)}>Edit</button>
                </div>
              </div>
            ))}

            <label>
              Default for new tasks
              <SelectField
                ariaLabel="Default status for new tasks"
                value={defaultStatusId}
                disabled={action.pending}
                options={activeWorkflow.statuses.map(s => ({ value: s.id, label: s.name, color: s.color }))}
                onChange={statusId =>
                  void action.run(
                    () => setDefaultStatus(statusId, activeWorkflow.id === 'default' ? undefined : activeWorkflow.id),
                    'Default status saved.',
                  )
                }
              />
            </label>
          </div>

          <div className="stack">
            <div className="row">
              <strong style={{ fontSize: 13 }}>
                <ShieldCheck size={14} style={{ verticalAlign: 'text-bottom', marginRight: 5 }} />
                Transitions, Conditions & Validators ({activeWorkflow.transitions.length})
              </strong>
              <button
                type="button"
                disabled={activeWorkflow.id === 'default' || activeWorkflow.statuses.length < 2}
                onClick={() => setEditTransition('new')}
              >
                <Plus size={14} /> Add transition
              </button>
            </div>

            {activeWorkflow.transitions.length === 0 ? (
              <div className="item muted" style={{ fontSize: 12.5 }}>
                {activeWorkflow.enforceTransitions
                  ? 'No transitions configured yet — strict mode blocks all status moves until you add allowed From → To transitions.'
                  : 'No transition rules configured. Any status can move to any other status unless strict mode is enabled or transition validators are added.'}
              </div>
            ) : (
              activeWorkflow.transitions.map(tr => {
                const fromStatus = activeWorkflow.statuses.find(s => s.id === tr.fromStatusId)
                const toStatus = activeWorkflow.statuses.find(s => s.id === tr.toStatusId)
                const ruleTags = [
                  ...(tr.allowedRoleKeys.length ? [`Roles: ${tr.allowedRoleKeys.join(', ')}`] : []),
                  ...(tr.requireAssignee ? ['Assignee required'] : []),
                  ...(tr.requireDueDate ? ['Due date required'] : []),
                  ...(tr.requireEstimate ? ['Estimate required'] : []),
                  ...(tr.requireOpenSubtasksDone ? ['Subtasks done'] : []),
                  ...(tr.requireBlockersResolved ? ['Blockers resolved'] : []),
                  ...(tr.requireResolution ? ['Resolution required'] : []),
                  ...(tr.promptComment ? ['Prompt comment'] : []),
                ]
                return (
                  <div className="row item" key={tr.id}>
                    <div className="stack" style={{ gap: 5 }}>
                      <div className="actions" style={{ flexWrap: 'wrap', gap: 6 }}>
                        <strong style={{ fontSize: 13 }}>{tr.name}</strong>
                        {fromStatus && <StatusBadge status={fromStatus} />}
                        <ArrowRight size={13} className="muted" />
                        {toStatus && <StatusBadge status={toStatus} />}
                      </div>
                      {ruleTags.length > 0 && (
                        <div className="chip-bar" style={{ gap: 4 }}>
                          {ruleTags.map(tag => (
                            <span key={tag} className="pill" style={{ fontSize: 11 }}>
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="actions">
                      <button type="button" onClick={() => setEditTransition(tr)}>Edit</button>
                      <button
                        type="button"
                        className="icon"
                        aria-label={`Delete transition ${tr.name}`}
                        disabled={action.pending}
                        onClick={() => void action.run(() => deleteTransition(tr.id), 'Transition removed.')}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </div>
      </section>

      {editStatus && (
        <WorkflowStatusDialog
          status={editStatus === 'new' ? undefined : editStatus}
          workflowId={activeWorkflow.id === 'default' ? undefined : activeWorkflow.id}
          workflowStatuses={activeWorkflow.statuses}
          data={data}
          close={() => setEditStatus(null)}
        />
      )}

      {showCreateWf && (
        <Dialog title="New workflow" close={() => setShowCreateWf(false)}>
          <form className="stack" onSubmit={submitWorkflow}>
            <label>
              Workflow name
              <input value={newWfName} onChange={e => setNewWfName(e.target.value)} placeholder="e.g. Engineering Delivery" required autoFocus />
            </label>
            <label>
              Description
              <input value={newWfDesc} onChange={e => setNewWfDesc(e.target.value)} placeholder="Optional workflow summary" />
            </label>
            <label>
              Template preset
              <SelectField
                ariaLabel="Workflow template preset"
                value={newWfPreset}
                options={[
                  { value: 'SOFTWARE', label: 'Software Delivery (Backlog → To Do → In Dev → Code Review → QA → Completed)' },
                  { value: 'MARKETING', label: 'Marketing Campaign (Ideas → Briefing → Drafting → Review → Published)' },
                  { value: 'OPERATIONS', label: 'Operations & Support (Inbox → Triaged → In Progress → Approval → Done)' },
                  { value: 'CLONE', label: 'Clone an existing workflow' },
                ]}
                onChange={value => setNewWfPreset(value as WorkflowPreset)}
              />
            </label>
            {newWfPreset === 'CLONE' && (
              <label>
                Copy from workflow
                <SelectField
                  ariaLabel="Source workflow"
                  value={newWfSourceId}
                  options={workflows.map(wf => ({ value: wf.id, label: wf.name }))}
                  onChange={setNewWfSourceId}
                />
              </label>
            )}
            <label className="check">
              <input type="checkbox" checked={newWfEnforce} onChange={e => setNewWfEnforce(e.target.checked)} />
              Enforce strict From → To transitions
            </label>
            <div className="actions">
              <button type="button" onClick={() => setShowCreateWf(false)}>Cancel</button>
              <button className="primary" disabled={action.pending || !newWfName.trim()}>Create workflow</button>
            </div>
          </form>
        </Dialog>
      )}

      {editTransition && (
        <TransitionEditorDialog
          workflow={activeWorkflow}
          transition={editTransition === 'new' ? undefined : editTransition}
          data={data}
          close={() => setEditTransition(null)}
        />
      )}
    </>
  )
}

function TransitionEditorDialog({
  workflow,
  transition,
  data,
  close,
}: {
  workflow: WorkflowDef
  transition?: WorkflowTransitionDef
  data: Workspace
  close: () => void
}) {
  const action = useAction()
  const firstId = workflow.statuses[0]?.id ?? ''
  const secondId = workflow.statuses[1]?.id ?? firstId
  const [name, setName] = useState(transition?.name ?? '')
  const [fromStatusId, setFromStatusId] = useState(transition?.fromStatusId ?? firstId)
  const [toStatusId, setToStatusId] = useState(transition?.toStatusId ?? secondId)
  const [allowedRoleKeys, setAllowedRoleKeys] = useState<string[]>(transition?.allowedRoleKeys ?? [])
  const [requireAssignee, setRequireAssignee] = useState(transition?.requireAssignee ?? false)
  const [requireDueDate, setRequireDueDate] = useState(transition?.requireDueDate ?? false)
  const [requireEstimate, setRequireEstimate] = useState(transition?.requireEstimate ?? false)
  const [requireOpenSubtasksDone, setRequireOpenSubtasksDone] = useState(transition?.requireOpenSubtasksDone ?? false)
  const [requireBlockersResolved, setRequireBlockersResolved] = useState(transition?.requireBlockersResolved ?? false)
  const [requireResolution, setRequireResolution] = useState(transition?.requireResolution ?? false)
  const [promptComment, setPromptComment] = useState(transition?.promptComment ?? false)

  const roleChoices = data.projectRoles?.length
    ? data.projectRoles.map(r => ({ key: r.key, name: r.name }))
    : [
        { key: 'ADMIN', name: 'Project Admin' },
        { key: 'EDITOR', name: 'Developer' },
        { key: 'CONTRIBUTOR', name: 'QA / Contributor' },
      ]

  function toggleRole(key: string) {
    setAllowedRoleKeys(prev => (prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]))
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!name.trim() || fromStatusId === toStatusId) return
    const payload = {
      name: name.trim(),
      fromStatusId,
      toStatusId,
      allowedRoleKeys,
      requireAssignee,
      requireDueDate,
      requireEstimate,
      requireOpenSubtasksDone,
      requireBlockersResolved,
      requireResolution,
      promptComment,
    }
    const ok = await action.run(
      () => (transition ? updateTransition(transition.id, payload) : createTransition(workflow.id, payload)),
      transition ? 'Transition updated.' : 'Transition added.',
    )
    if (ok) close()
  }

  return (
    <Dialog title={transition ? 'Edit transition rule' : 'New transition rule'} close={close}>
      <form className="stack" onSubmit={submit}>
        <Feedback value={action.feedback} />
        <label>
          Transition name
          <input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Send to QA, Complete Issue" required autoFocus />
        </label>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <label>
            From status
            <SelectField
              ariaLabel="From status"
              value={fromStatusId}
              options={workflow.statuses.map(s => ({ value: s.id, label: s.name, color: s.color }))}
              onChange={setFromStatusId}
            />
          </label>
          <label>
            To status
            <SelectField
              ariaLabel="To status"
              value={toStatusId}
              options={workflow.statuses.map(s => ({ value: s.id, label: s.name, color: s.color }))}
              onChange={setToStatusId}
            />
          </label>
        </div>

        <div className="stack" style={{ gap: 6 }}>
          <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-2)' }}>
            Condition: Restrict to project roles (leave empty for everyone with transition access)
          </span>
          <div className="chip-bar">
            {roleChoices.map(role => {
              const active = allowedRoleKeys.includes(role.key)
              return (
                <button
                  key={role.key}
                  type="button"
                  className={'filter-chip blue' + (active ? ' active' : '')}
                  onClick={() => toggleRole(role.key)}
                >
                  {role.name}
                </button>
              )
            })}
          </div>
        </div>

        <div className="stack" style={{ gap: 8 }}>
          <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-2)' }}>Validators & Transition Screen</span>
          <label className="check"><input type="checkbox" checked={requireAssignee} onChange={e => setRequireAssignee(e.target.checked)} />Require Assignee before moving</label>
          <label className="check"><input type="checkbox" checked={requireDueDate} onChange={e => setRequireDueDate(e.target.checked)} />Require Due date before moving</label>
          <label className="check"><input type="checkbox" checked={requireEstimate} onChange={e => setRequireEstimate(e.target.checked)} />Require Estimate before moving</label>
          <label className="check"><input type="checkbox" checked={requireOpenSubtasksDone} onChange={e => setRequireOpenSubtasksDone(e.target.checked)} />Require all open subtasks to be completed</label>
          <label className="check"><input type="checkbox" checked={requireBlockersResolved} onChange={e => setRequireBlockersResolved(e.target.checked)} />Require all blocking issues to be resolved</label>
          <label className="check"><input type="checkbox" checked={requireResolution} onChange={e => setRequireResolution(e.target.checked)} />Require Resolution when completing issue</label>
          <label className="check"><input type="checkbox" checked={promptComment} onChange={e => setPromptComment(e.target.checked)} />Prompt for transition comment modal</label>
        </div>

        <div className="actions">
          <button type="button" onClick={close}>Cancel</button>
          <button className="primary" disabled={action.pending || !name.trim() || fromStatusId === toStatusId}>
            {transition ? 'Save rule' : 'Create rule'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
