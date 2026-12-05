import { useQuery } from '@tanstack/react-query'
import { ArrowRight, CheckCircle2, Plus, Rocket, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useAction } from '../../hooks/useAction'
import { createRelease, deleteRelease, getProjectReleases, updateRelease } from '../../services/lists/lists.api'
import { type Project, type Release } from '../../types/workspace'
import { readableDate } from '../../utils/format'
import { Dialog } from '../common/Dialog'
import { Empty, Feedback } from '../common/Feedback'
import { DatePicker } from '../ui/DatePicker'

export function ProjectReleasesPanel({
  project,
  canEdit,
  onFilterRelease,
}: {
  project: Project
  canEdit: boolean
  onFilterRelease: (releaseId: string) => void
}) {
  const action = useAction()
  const releasesQuery = useQuery({
    queryKey: ['project-releases', project.id],
    queryFn: () => getProjectReleases(project.id),
  })
  const [modalRelease, setModalRelease] = useState<Release | 'new' | null>(null)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [startDate, setStartDate] = useState('')
  const [releaseDate, setReleaseDate] = useState('')

  const releases = releasesQuery.data ?? []

  function openNew() {
    setName('')
    setDescription('')
    setStartDate('')
    setReleaseDate('')
    setModalRelease('new')
  }

  function openEdit(rel: Release) {
    setName(rel.name)
    setDescription(rel.description)
    setStartDate(rel.startDate ?? '')
    setReleaseDate(rel.releaseDate ?? '')
    setModalRelease(rel)
  }

  async function saveForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const payload = {
      name: name.trim(),
      description: description.trim(),
      startDate: startDate || null,
      releaseDate: releaseDate || null,
    }
    const ok = modalRelease === 'new'
      ? await action.run(() => createRelease(project.id, payload), 'Release created.')
      : await action.run(() => updateRelease(project.id, (modalRelease as Release).id, payload), 'Release updated.')
    if (ok) setModalRelease(null)
  }

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="row">
        <div>
          <h2 style={{ fontSize: 15 }}>Releases &amp; Fix Versions</h2>
          <small>Track release milestones, completion progress, and ship builds for {project.name}.</small>
        </div>
        {canEdit && (
          <button type="button" className="primary" onClick={openNew}>
            <Plus size={15} strokeWidth={2.5} /> Create release
          </button>
        )}
      </div>

      <Feedback value={action.feedback || releasesQuery.error?.message} />

      {releasesQuery.isPending && <Empty>Loading releases…</Empty>}
      {!releasesQuery.isPending && !releases.length && (
        <Empty>
          <Rocket size={26} />
          <h2>No releases yet</h2>
          <p>Create your first version (e.g. v1.0.0) to group issues into releases.</p>
          {canEdit && (
            <button type="button" className="primary" onClick={openNew}>Create release</button>
          )}
        </Empty>
      )}

      <div className="settings-grid">
        {releases.map(rel => {
          const total = rel.totalCount ?? 0
          const done = rel.completedCount ?? 0
          const pct = total > 0 ? Math.round((done / total) * 100) : 0
          const isReleased = rel.status === 'RELEASED'
          return (
            <article className="release-card" key={rel.id}>
              <div className="row">
                <div className="actions">
                  <span className={'release-pill' + (isReleased ? ' released' : '')}>
                    {isReleased ? <CheckCircle2 size={12} /> : <Rocket size={12} />}
                    {rel.status}
                  </span>
                  <strong style={{ fontSize: 15 }}>{rel.name}</strong>
                </div>
                {canEdit && (
                  <div className="actions">
                    <button type="button" className="ghost" onClick={() => openEdit(rel)}>Edit</button>
                    {!isReleased ? (
                      <button
                        type="button"
                        className="secondary"
                        disabled={action.pending}
                        onClick={() =>
                          void action.run(() => updateRelease(project.id, rel.id, { status: 'RELEASED' }), `${rel.name} marked as released.`)
                        }
                      >
                        Ship release
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="ghost"
                        disabled={action.pending}
                        onClick={() =>
                          void action.run(() => updateRelease(project.id, rel.id, { status: 'UNRELEASED' }), `${rel.name} reopened.`)
                        }
                      >
                        Reopen
                      </button>
                    )}
                    <button
                      type="button"
                      className="icon"
                      aria-label={'Delete ' + rel.name}
                      onClick={() => void action.run(() => deleteRelease(project.id, rel.id), 'Release deleted.')}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                )}
              </div>

              {rel.description && <p className="muted" style={{ fontSize: 12.5 }}>{rel.description}</p>}

              <div className="subtask-progress">
                <div className="subtask-progress-track">
                  <div className="subtask-progress-fill" style={{ width: `${pct}%` }} />
                </div>
                <small>{done}/{total} issues ({pct}%)</small>
              </div>

              <div className="row">
                <small>
                  {rel.startDate ? `Start ${readableDate(rel.startDate)} · ` : ''}
                  {rel.releaseDate ? `Target ${readableDate(rel.releaseDate)}` : 'No target date'}
                </small>
                <button type="button" className="ghost" onClick={() => onFilterRelease(rel.id)}>
                  View issues <ArrowRight size={13} />
                </button>
              </div>
            </article>
          )
        })}
      </div>

      {modalRelease && (
        <Dialog title={modalRelease === 'new' ? 'Create Release' : 'Edit Release'} close={() => setModalRelease(null)}>
          <form className="stack" onSubmit={saveForm}>
            <label>
              Version name *
              <input value={name} onChange={e => setName(e.target.value)} required autoFocus placeholder="e.g. v1.2.0 or Q4 Launch" />
            </label>
            <label>
              Release notes / description
              <textarea value={description} onChange={e => setDescription(e.target.value)} rows={3} placeholder="Key features and fixes included…" />
            </label>
            <div className="form-grid">
              <div className="task-field">
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-2)' }}>Start date</span>
                <DatePicker value={startDate} onChange={setStartDate} placeholder="Start date" />
              </div>
              <div className="task-field">
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-2)' }}>Release date</span>
                <DatePicker value={releaseDate} onChange={setReleaseDate} placeholder="Target date" />
              </div>
            </div>
            <Feedback value={action.feedback} />
            <div className="modal-footer">
              <button type="button" onClick={() => setModalRelease(null)}>Cancel</button>
              <button type="submit" className="primary" disabled={!name.trim() || action.pending}>
                {modalRelease === 'new' ? 'Create release' : 'Save release'}
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  )
}
