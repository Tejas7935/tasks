import { useQuery } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { useAction } from '../../hooks/useAction'
import { getTemplates, instantiateTemplate } from '../../services/library/library.api'
import { createProject } from '../../services/lists/lists.api'
import { type Workspace } from '../../types/workspace'
import { deriveProjectKey } from '../../utils/format'
import { hasWorkspacePermission } from '../../utils/permissions'
import { Dialog } from '../common/Dialog'
import { Feedback } from '../common/Feedback'
import { SelectField } from '../ui/SelectField'
import { ColorSwatchPicker, LIST_COLORS } from './ColorSwatchPicker'
import { MemberRolePicker, type MemberDraft } from './MemberRolePicker'

export function NewListDialog({
  data,
  close,
  createdProject,
}: {
  data?: Workspace
  close: () => void
  createdProject: (id: string) => void
}) {
  const action = useAction()
  const [name, setName] = useState('')
  const [key, setKey] = useState('')
  const [keyEdited, setKeyEdited] = useState(false)
  const [description, setDescription] = useState('')
  const [color, setColor] = useState(LIST_COLORS[0]!)
  const [templateId, setTemplateId] = useState('')
  const [members, setMembers] = useState<MemberDraft[]>([])

  const templates = useQuery({
    queryKey: ['templates'],
    queryFn: getTemplates,
    enabled: Boolean(data && hasWorkspacePermission(data, 'MANAGE_WORKSPACE')),
  })
  const projectTemplates = (templates.data ?? []).filter(item => item.kind === 'PROJECT' || item.kind === 'LIST')

  const effectiveKey = keyEdited ? key.toUpperCase() : deriveProjectKey(name)

  async function addProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!name.trim()) return
    if (templateId) {
      const result = await action.run(
        () => instantiateTemplate(templateId, { name: name.trim(), key: effectiveKey || undefined }),
        'Project created from template.',
      )
      if (result?.projectId) {
        close()
        createdProject(result.projectId)
      }
      return
    }
    const created = await action.run(
      () =>
        createProject({
          name: name.trim(),
          key: effectiveKey || undefined,
          description: description.trim(),
          color,
          members: members.map(m =>
        m.roleId ? { userId: m.user.id, roleId: m.roleId } : { userId: m.user.id, role: m.role },
      ),
        }),
      'Project created.',
    )
    if (created) {
      close()
      createdProject(created.id)
    }
  }

  return (
    <Dialog title="Create Project" close={close}>
      <form className="stack" onSubmit={addProject}>
        {projectTemplates.length > 0 && (
          <label>
            Start from template (optional)
            <SelectField
              ariaLabel="Start from template"
              value={templateId}
              searchable
              clearable
              clearLabel="Blank project"
              options={projectTemplates.map(template => ({ value: template.id, label: template.name }))}
              onChange={setTemplateId}
            />
          </label>
        )}

        <div className="form-grid" style={{ gridTemplateColumns: '1.6fr 0.9fr' }}>
          <label>
            Project name *
            <input
              value={name}
              onChange={event => {
                setName(event.target.value)
                if (!keyEdited) setKey(deriveProjectKey(event.target.value))
              }}
              required
              maxLength={200}
              autoFocus
              placeholder="e.g. Web Platform, Mobile App"
            />
          </label>
          <label>
            Project key *
            <input
              value={effectiveKey}
              onChange={event => {
                setKeyEdited(true)
                setKey(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))
              }}
              maxLength={6}
              placeholder="e.g. WEB"
            />
          </label>
        </div>

        {!templateId && (
          <>
            <label>
              Description
              <textarea
                value={description}
                onChange={event => setDescription(event.target.value)}
                rows={2}
                placeholder="What does this project deliver?"
              />
            </label>

            <ColorSwatchPicker value={color} onChange={setColor} />

            {data && (
              <div className="stack" style={{ gap: 6 }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-2)' }}>Members</span>
                <MemberRolePicker
                  members={members}
                  allUsers={data.users}
                  projectRoles={data.projectRoles}
                  currentUserId={data.actor.id}
                  onAdd={(user, roleIdOrLegacy) => {
                    const matched = data.projectRoles?.find(r => r.id === roleIdOrLegacy)
                    const legacyRole: 'EDITOR' | 'VIEWER' = matched
                      ? (matched.permissions.includes('EDIT_ISSUES') || matched.permissions.includes('MANAGE_PROJECT') ? 'EDITOR' : 'VIEWER')
                      : (roleIdOrLegacy as 'EDITOR' | 'VIEWER')
                    setMembers(prev => [...prev, { user, role: legacyRole, roleId: matched?.id }])
                  }}
                  onRoleChange={(userId, roleIdOrLegacy) => {
                    const matched = data.projectRoles?.find(r => r.id === roleIdOrLegacy)
                    const legacyRole: 'EDITOR' | 'VIEWER' = matched
                      ? (matched.permissions.includes('EDIT_ISSUES') || matched.permissions.includes('MANAGE_PROJECT') ? 'EDITOR' : 'VIEWER')
                      : (roleIdOrLegacy as 'EDITOR' | 'VIEWER')
                    setMembers(prev =>
                      prev.map(m => (m.user.id === userId ? { ...m, role: legacyRole, roleId: matched?.id } : m)),
                    )
                  }}
                  onRemove={userId => setMembers(prev => prev.filter(m => m.user.id !== userId))}
                />
              </div>
            )}
          </>
        )}

        <div className="item row" style={{ background: 'var(--surface-3)' }}>
          <div className="actions">
            <span className="nav-code" style={{ background: color }}>{effectiveKey || 'PRJ'}</span>
            <strong style={{ fontSize: 13 }}>{name.trim() || 'New project preview'}</strong>
          </div>
          <small>{effectiveKey ? `Issues start at ${effectiveKey}-1` : ''}</small>
        </div>

        <Feedback value={action.feedback} />

        <div className="modal-footer">
          <button type="button" onClick={close} disabled={action.pending}>Cancel</button>
          <button type="submit" className="primary" disabled={!name.trim() || action.pending}>
            {templateId ? 'Create from template' : 'Create project'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
