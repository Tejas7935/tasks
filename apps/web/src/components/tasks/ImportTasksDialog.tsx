import { useState } from 'react'
import { useAction } from '../../hooks/useAction'
import { executeImport, previewImport, type ImportPreview, type ImportResult } from '../../services/library/library.api'
import { type Workspace } from '../../types/workspace'
import { Dialog } from '../common/Dialog'
import { Feedback } from '../common/Feedback'
import { SelectField } from '../ui/SelectField'

const columnNames: Record<string, string> = {
  title: 'Issue summary',
  description: 'Description',
  issueType: 'Issue type (Epic/Story/Task/Bug)',
  status: 'Status',
  priority: 'Priority',
  startDate: 'Start date',
  dueDate: 'Due date',
  tags: 'Tags',
}

export function ImportTasksDialog({
  data,
  defaultProjectId = '',
  close,
}: {
  data: Workspace
  defaultProjectId?: string
  close: () => void
}) {
  const projects = data.projects.filter(
    project => !project.archivedAt && (data.actor.role === 'OWNER' || project.access.some(entry => entry.user.id === data.actor.id && entry.role === 'EDITOR')),
  )
  const [preview, setPreview] = useState<ImportPreview | null>(null)
  const [validation, setValidation] = useState<ImportResult | null>(null)
  const [projectId, setProjectId] = useState(defaultProjectId || projects[0]?.id || '')
  const action = useAction()

  async function submitImport(validateOnly: boolean) {
    if (!preview) return
    const result = await action.run(
      () => executeImport({ rows: preview.rows, mapping: preview.mapping, projectId: projectId || undefined, validateOnly }),
    )
    if (!result) return
    setValidation(result)
    if (result.created) {
      action.setFeedback(`Imported ${result.created} issues.`, 'success')
      close()
    }
  }

  return (
    <Dialog title="Import issues from spreadsheet" close={close} wide>
      <div className="stack">
        <p className="muted">
          Upload a <strong>.csv</strong> or <strong>.xlsx</strong> file (up to 500 issues) to bulk-create issues into a Project.
        </p>
        <label>
          Spreadsheet (.csv or .xlsx)
          <input
            type="file"
            accept=".csv,.xlsx"
            disabled={action.pending}
            onChange={async event => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (!file) return
              const form = new FormData()
              form.append('file', file)
              const result = await action.run(() => previewImport(form))
              if (result) {
                setPreview(result)
                setValidation(null)
              }
            }}
          />
        </label>

        {preview && (
          <>
            <p><strong>{preview.rows.length} rows</strong> found. Match the columns below before importing.</p>
            <label>
              Destination project
              <SelectField
                ariaLabel="Destination project"
                value={projectId}
                searchable
                options={projects.map(project => ({ value: project.id, label: `${project.name} (${project.key})`, color: project.color }))}
                onChange={next => {
                  setProjectId(next)
                  setValidation(null)
                }}
              />
            </label>
            <div className="form-grid">
              {Object.entries(columnNames).map(([id, label]) => (
                <label key={id}>
                  {label}
                  <SelectField
                    ariaLabel={label}
                    value={String(preview.mapping[id] ?? -1)}
                    searchable
                    options={[
                      { value: '-1', label: 'Skip column' },
                      ...preview.columns.map((column, index) => ({
                        value: String(index),
                        label: column || 'Column ' + (index + 1),
                      })),
                    ]}
                    onChange={next => {
                      const column = Number(next)
                      setPreview({ ...preview, mapping: { ...preview.mapping, [id]: column } })
                      setValidation(null)
                    }}
                  />
                </label>
              ))}
            </div>
            <div className="import-preview" tabIndex={0} aria-label="Preview of first five rows" role="region">
              <table>
                <thead>
                  <tr>{preview.columns.map((column, index) => <th key={index}>{column || 'Column ' + (index + 1)}</th>)}</tr>
                </thead>
                <tbody>
                  {preview.rows.slice(0, 5).map((row, index) => (
                    <tr key={index}>{preview.columns.map((_, column) => <td key={column}>{row[column]}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </div>
            {validation && (
              <section className="stack">
                <strong>{validation.valid} valid rows</strong>
                {validation.errors.slice(0, 20).map(error => (
                  <p className="overdue" key={error.row}>Row {error.row} · {error.message}</p>
                ))}
                {validation.errors.length > 20 && <p>And {validation.errors.length - 20} more errors.</p>}
              </section>
            )}
            <div className="actions">
              <button type="button" disabled={action.pending || preview.mapping.title < 0} onClick={() => void submitImport(true)}>
                Validate rows
              </button>
              <button
                type="button"
                className="primary"
                disabled={action.pending || !validation || !!validation.errors.length}
                onClick={() => void submitImport(false)}
              >
                Import issues
              </button>
            </div>
          </>
        )}
        <Feedback value={action.feedback} />
      </div>
    </Dialog>
  )
}
