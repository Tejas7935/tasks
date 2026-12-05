import { Archive, Columns3, GitBranch, Users } from 'lucide-react'
import { useState } from 'react'
import { useAction } from '../../hooks/useAction'
import { saveTemplate } from '../../services/library/library.api'
import { setProjectWorkflow, updateProject } from '../../services/lists/lists.api'
import { type Project, type Workspace } from '../../types/workspace'
import { hasProjectPermission, hasWorkspacePermission } from '../../utils/permissions'
import { ConfirmDialog } from '../common/ConfirmDialog'
import { Dialog } from '../common/Dialog'
import { Feedback } from '../common/Feedback'
import { SelectField } from '../ui/SelectField'
import { ColorSwatchPicker } from './ColorSwatchPicker'

export function ListSettingsDialog({
  data,
  project,
  close,
  archived,
  openMembers,
  openBoardColumns,
}: {
  data: Workspace
  project: Project
  close: () => void
  archived: () => void
  openMembers?: () => void
  openBoardColumns?: () => void
}) {
  const action = useAction()
  const [color, setColor] = useState(project.color)
  const [key, setKey] = useState(project.key)
  const [workflowId, setWorkflowId] = useState(project.workflowId ?? '')
  const [template, setTemplate] = useState('')
  const [confirmArchive, setConfirmArchive] = useState(false)
  const canManageProject =
    hasWorkspacePermission(data, 'MANAGE_WORKSPACE') ||
    hasProjectPermission(data, project, 'MANAGE_PROJECT')

  return (
    <Dialog title="Project settings" close={close}>
      <div className="stack">
        <form
          className="stack"
          onSubmit={event => {
            event.preventDefault()
            const form = new FormData(event.currentTarget)
            void action.run(
              () =>
                updateProject(project.id, {
                  name: form.get('name'),
                  key,
                  description: form.get('description'),
                  color,
                  pinned: form.has('pinned'),
                  position: Number(form.get('position')),
                }),
              'Project saved.',
            )
          }}
        >
          <div className="form-grid" style={{ gridTemplateColumns: '1.6fr 0.9fr' }}>
            <label>Name<input name="name" defaultValue={project.name} required /></label>
            <label>
              Key
              <input
                name="key"
                value={key}
                onChange={event => setKey(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
                required
                maxLength={6}
              />
            </label>
          </div>
          <label>Description<textarea name="description" defaultValue={project.description} rows={3} /></label>
          <ColorSwatchPicker value={color} onChange={setColor} />
          <label>Sidebar order<input type="number" min="0" name="position" defaultValue={project.position} /></label>
          <label className="check"><input name="pinned" type="checkbox" defaultChecked={project.pinned} />Pin in sidebar</label>
          <div className="actions" style={{ flexWrap: 'wrap' }}>
            <button className="primary" disabled={action.pending}>Save project</button>
            {openMembers && (
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  close()
                  openMembers()
                }}
              >
                <Users size={14} /> Manage members
              </button>
            )}
            {openBoardColumns && canManageProject && (
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  close()
                  openBoardColumns()
                }}
              >
                <Columns3 size={14} /> Board columns
              </button>
            )}
          </div>
        </form>

        {canManageProject && (data.workflows?.length ?? 0) > 0 && (
          <section className="stack separated">
            <div className="section-title"><GitBranch size={15} /><h3>Project workflow</h3></div>
            <p className="muted">
              Assign a custom workflow scheme to this project. Switching workflows maps existing issues to matching statuses and resets custom board columns.
            </p>
            <div className="row" style={{ gap: 10, alignItems: 'end' }}>
              <label className="grow">
                Active workflow
                <SelectField
                  ariaLabel="Project workflow"
                  value={workflowId}
                  options={[
                    { value: '', label: 'Workspace Default Workflow' },
                    ...(data.workflows ?? []).map(wf => ({
                      value: wf.id,
                      label: wf.isDefault ? `${wf.name} (Default)` : wf.name,
                    })),
                  ]}
                  onChange={setWorkflowId}
                />
              </label>
              <button
                type="button"
                disabled={action.pending || workflowId === (project.workflowId ?? '')}
                onClick={() =>
                  void action.run(
                    () => setProjectWorkflow(project.id, workflowId || null),
                    'Project workflow updated.',
                  )
                }
              >
                Apply workflow
              </button>
            </div>
          </section>
        )}

        {hasWorkspacePermission(data, 'MANAGE_WORKSPACE') && (
          <section className="stack separated">
            <h3>Save as reusable template</h3>
            <p className="muted">
              Saves this project’s description and current issues as a blueprint so you can spin up similar projects later from <strong>Create Project</strong> or <strong>Templates &amp; Import</strong>.
            </p>
            <form
              className="row"
              onSubmit={event => {
                event.preventDefault()
                void action.run(() => saveTemplate('PROJECT', project.id, template), 'Project template saved.').then(res => {
                  if (res) setTemplate('')
                })
              }}
            >
              <label className="grow">
                Template name
                <input value={template} onChange={event => setTemplate(event.target.value)} required placeholder="e.g. Client Onboarding Blueprint" />
              </label>
              <button>Save template</button>
            </form>
          </section>
        )}

        <div className="separated">
          <button type="button" className="danger" disabled={action.pending} onClick={() => setConfirmArchive(true)}>
            <Archive size={15} /> Archive project
          </button>
        </div>
        <Feedback value={action.feedback} />
      </div>

      {confirmArchive && (
        <ConfirmDialog
          title="Archive project"
          message={`Archive “${project.name}”? You can restore it anytime from Archive.`}
          confirmLabel="Archive project"
          danger
          pending={action.pending}
          onCancel={() => setConfirmArchive(false)}
          onConfirm={async () => {
            setConfirmArchive(false)
            if (await action.run(() => updateProject(project.id, { archived: true }), 'Project archived.')) archived()
          }}
        />
      )}
    </Dialog>
  )
}
