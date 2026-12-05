import { useState, type FormEvent } from 'react'
import { useAction } from '../../hooks/useAction'
import { createKnowledgeBase, updateKnowledgeBase } from '../../services/knowledge/knowledge.api'
import type { KnowledgeBaseSummary } from '../../types/knowledge'
import type { Workspace } from '../../types/workspace'
import { deriveProjectKey } from '../../utils/format'
import { Dialog } from '../common/Dialog'
import { Feedback } from '../common/Feedback'
import { ColorSwatchPicker, LIST_COLORS } from '../lists/ColorSwatchPicker'
import { MultiSelectField } from '../ui/MultiSelectField'

export function KnowledgeBaseDialog({
  data,
  editing,
  close,
  onSaved,
}: {
  data: Workspace
  editing?: KnowledgeBaseSummary
  close: () => void
  onSaved?: (kb: KnowledgeBaseSummary) => void
}) {
  const action = useAction()
  const [name, setName] = useState(editing?.name ?? '')
  const [key, setKey] = useState(editing?.key ?? '')
  const [keyEdited, setKeyEdited] = useState(Boolean(editing))
  const [description, setDescription] = useState(editing?.description ?? '')
  const [color, setColor] = useState(editing?.color ?? LIST_COLORS[0]!)
  const [projectIds, setProjectIds] = useState<string[]>(() => editing?.projects.map(p => p.project.id) ?? [])
  const [teamIds, setTeamIds] = useState<string[]>(() => editing?.teams?.map(t => t.team.id) ?? [])

  const effectiveKey = keyEdited ? key.toUpperCase() : deriveProjectKey(name)
  const activeProjects = data.projects.filter(p => !p.archivedAt)
  const activeTeams = (data.teams ?? []).filter(t => !t.archivedAt)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!name.trim()) return
    const payload = {
      name: name.trim(),
      key: effectiveKey || undefined,
      description: description.trim(),
      color,
      projectIds,
      teamIds,
    }
    const result = await action.run(
      () => (editing ? updateKnowledgeBase(editing.id, payload) : createKnowledgeBase(payload)),
      editing ? 'Knowledge Base updated.' : 'Knowledge Base created.',
    )
    if (result) {
      close()
      onSaved?.(result)
    }
  }

  return (
    <Dialog title={editing ? `Settings · ${editing.key}` : 'Create Knowledge Base'} close={close}>
      <form className="stack" onSubmit={submit}>
        <div className="form-grid">
          <label>
            Name *
            <input
              required
              autoFocus
              maxLength={100}
              placeholder="e.g. Engineering Handbook"
              value={name}
              onChange={e => setName(e.target.value)}
            />
          </label>
          <label>
            Space key *
            <input
              required
              maxLength={8}
              style={{ textTransform: 'uppercase' }}
              placeholder="ENG"
              value={effectiveKey}
              onChange={e => {
                setKeyEdited(true)
                setKey(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
              }}
            />
          </label>
        </div>

        <label>
          Description
          <textarea
            rows={2}
            maxLength={1000}
            placeholder="Architecture specs, runbooks, decisions, and team docs…"
            value={description}
            onChange={e => setDescription(e.target.value)}
          />
        </label>

        <ColorSwatchPicker value={color} onChange={setColor} />

        {activeProjects.length > 0 && (
          <div className="task-field">
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-2)' }}>
              Linked Projects (optional)
            </span>
            <MultiSelectField
              ariaLabel="Linked projects"
              placeholder="Link projects…"
              searchPlaceholder="Search projects…"
              options={activeProjects.map(p => ({ value: p.id, label: `${p.name} (${p.key})`, color: p.color }))}
              value={projectIds}
              onChange={setProjectIds}
            />
          </div>
        )}

        {activeTeams.length > 0 && (
          <div className="task-field">
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-2)' }}>
              Teams with access (optional)
            </span>
            <MultiSelectField
              ariaLabel="Teams"
              placeholder="Assign teams…"
              searchPlaceholder="Search teams…"
              options={activeTeams.map(t => ({ value: t.id, label: `${t.name} (${t.key})`, color: t.color }))}
              value={teamIds}
              onChange={setTeamIds}
            />
          </div>
        )}

        <Feedback value={action.feedback} />

        <div className="modal-footer">
          <button type="button" onClick={close} disabled={action.pending}>
            Cancel
          </button>
          <button type="submit" className="primary" disabled={action.pending || !name.trim()}>
            {editing ? 'Save changes' : 'Create Knowledge Base'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
