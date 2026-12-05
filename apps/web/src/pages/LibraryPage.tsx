import { useQuery } from '@tanstack/react-query'
import { ClipboardList, FileSpreadsheet, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { ConfirmDialog } from '../components/common/ConfirmDialog'
import { Dialog } from '../components/common/Dialog'
import { Empty, Feedback } from '../components/common/Feedback'
import { SelectField } from '../components/ui/SelectField'
import { useAction } from '../hooks/useAction'
import { deleteTemplate, executeImport, getTemplates, instantiateTemplate, previewImport, type ImportPreview, type ImportResult, type Template } from '../services/library/library.api'
import { type Workspace } from '../types/workspace'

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

export function LibraryPage({
  data,
  openTask,
  openProject,
}: {
  data: Workspace
  openTask: (id: string) => void
  openProject: (id: string) => void
}) {
  const templates = useQuery({ queryKey: ['templates'], queryFn: getTemplates })
  const projects = data.projects.filter(
    project => !project.archivedAt && (data.actor.role === 'OWNER' || project.access.some(entry => entry.role === 'EDITOR')),
  )
  const [preview, setPreview] = useState<ImportPreview | null>(null)
  const [validation, setValidation] = useState<ImportResult | null>(null)
  const [projectId, setProjectId] = useState(projects[0]?.id ?? '')
  const [template, setTemplate] = useState<Template | null>(null)
  const [templateProjectId, setTemplateProjectId] = useState(projects[0]?.id ?? '')
  const [confirmDelete, setConfirmDelete] = useState<Template | null>(null)
  const action = useAction()

  async function submitImport(validateOnly: boolean) {
    if (!preview) return
    const result = await action.run(
      () => executeImport({ rows: preview.rows, mapping: preview.mapping, projectId: projectId || undefined, validateOnly }),
    )
    if (!result) return
    setValidation(result)
    if (result.created) {
      setPreview(null)
      action.setFeedback('Imported ' + result.created + ' issues.', 'success')
    }
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Templates &amp; Import</h1>
          <p>Create issues or projects from a template, or bulk import from a CSV/Excel spreadsheet.</p>
        </div>
      </div>
      <Feedback value={action.feedback || templates.error?.message} />
      <div className="settings-grid">
        <section className="card panel stack">
          <div className="section-title"><ClipboardList size={18} /><h2>Templates</h2></div>
          {templates.data?.length === 0 && <Empty>Save a template from an Issue or a Project.</Empty>}
          {templates.data?.map(row => {
            const isIssueTemplate = row.kind === 'ISSUE' || row.kind === 'TASK'
            return (
              <div className="row item" key={row.id}>
                <div>
                  <strong>{row.name}</strong>
                  <small>{isIssueTemplate ? 'Issue template' : 'Project blueprint'}</small>
                </div>
                <div className="actions">
                  <button
                    className="secondary"
                    onClick={() => {
                      setTemplateProjectId(projects[0]?.id ?? '')
                      setTemplate(row)
                    }}
                  >
                    Use
                  </button>
                  {data.actor.role === 'OWNER' && (
                    <button
                      className="icon"
                      aria-label={'Delete ' + row.name}
                      onClick={() => setConfirmDelete(row)}
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </section>

        <section className="card panel stack">
          <div className="section-title"><FileSpreadsheet size={18} /><h2>Import issues</h2></div>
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
              <p>{preview.rows.length} rows found. Match the columns before importing.</p>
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
                  <strong>{validation.valid} valid</strong>
                  {validation.errors.slice(0, 20).map(error => (
                    <p className="overdue" key={error.row}>Row {error.row} · {error.message}</p>
                  ))}
                  {validation.errors.length > 20 && <p>And {validation.errors.length - 20} more errors.</p>}
                </section>
              )}
              <div className="actions">
                <button disabled={action.pending || preview.mapping.title < 0} onClick={() => void submitImport(true)}>
                  Validate
                </button>
                <button
                  className="primary"
                  disabled={action.pending || !validation || !!validation.errors.length}
                  onClick={() => void submitImport(false)}
                >
                  Import issues
                </button>
              </div>
            </>
          )}
        </section>
      </div>

      {template && (() => {
        const isIssueTemplate = template.kind === 'ISSUE' || template.kind === 'TASK'
        return (
          <Dialog
            title={'Use ' + template.name}
            close={() => {
              setTemplate(null)
              setTemplateProjectId(projects[0]?.id ?? '')
            }}
          >
            <form
              className="stack"
              onSubmit={async event => {
                event.preventDefault()
                const values = new FormData(event.currentTarget)
                const rawKey = String(values.get('key') ?? '').trim().toUpperCase()
                const result = await action.run(() =>
                  instantiateTemplate(template.id, {
                    projectId: isIssueTemplate ? (templateProjectId || undefined) : undefined,
                    name: values.get('name') || undefined,
                    key: !isIssueTemplate && rawKey ? rawKey : undefined,
                  }),
                )
                if (result) {
                  setTemplate(null)
                  if (result.taskId) openTask(result.taskId)
                  if (result.projectId) openProject(result.projectId)
                }
              }}
            >
              <label>
                {isIssueTemplate ? 'Issue summary' : 'New project name'}
                <input name="name" placeholder={template.name} />
              </label>
              {isIssueTemplate ? (
                <label>
                  Destination project
                  <SelectField
                    name="projectId"
                    ariaLabel="Destination project"
                    value={templateProjectId}
                    searchable
                    options={projects.map(project => ({ value: project.id, label: `${project.name} (${project.key})`, color: project.color }))}
                    onChange={setTemplateProjectId}
                  />
                </label>
              ) : (
                <label>
                  Project key (optional)
                  <input name="key" maxLength={6} placeholder="Auto-generated if blank" />
                </label>
              )}
              <Feedback value={action.feedback} />
              <button className="primary" disabled={action.pending}>Use template</button>
            </form>
          </Dialog>
        )
      })()}

      {confirmDelete && (
        <ConfirmDialog
          title="Delete template"
          message={`Delete template “${confirmDelete.name}”? Existing issues created from it will not be affected.`}
          confirmLabel="Delete"
          danger
          pending={action.pending}
          onCancel={() => setConfirmDelete(null)}
          onConfirm={() => {
            const target = confirmDelete
            setConfirmDelete(null)
            void action.run(() => deleteTemplate(target.id), 'Template deleted.')
          }}
        />
      )}
    </>
  )
}
