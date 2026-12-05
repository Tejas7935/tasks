import { ArrowDown, ArrowUp, Columns3, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useAction } from '../../hooks/useAction'
import { setBoardColumns } from '../../services/lists/lists.api'
import type { Project, Workspace } from '../../types/workspace'
import { getProjectStatuses } from '../../utils/workflow'
import { Dialog } from '../common/Dialog'
import { Feedback } from '../common/Feedback'

type DraftColumn = {
  key: string
  name: string
  statusIds: string[]
  wipLimit: string
}

export function BoardColumnsDialog({
  project,
  data,
  close,
}: {
  project: Project
  data: Workspace
  close: () => void
}) {
  const action = useAction()
  const statuses = getProjectStatuses(data, project.id)
  const initialCols: DraftColumn[] = project.boardColumns?.length
    ? project.boardColumns.map((c, idx) => ({
        key: c.id + '-' + idx,
        name: c.name,
        statusIds: c.statusIds,
        wipLimit: c.wipLimit ? String(c.wipLimit) : '',
      }))
    : statuses.map((s, idx) => ({
        key: s.id + '-' + idx,
        name: s.name,
        statusIds: [s.id],
        wipLimit: '',
      }))

  const [columns, setColumns] = useState<DraftColumn[]>(initialCols)

  const mappedStatusIds = new Set(columns.flatMap(c => c.statusIds))
  const unmappedStatuses = statuses.filter(s => !mappedStatusIds.has(s.id))

  function updateColumn(index: number, patch: Partial<DraftColumn>) {
    setColumns(prev => prev.map((c, i) => (i === index ? { ...c, ...patch } : c)))
  }

  function toggleStatus(colIndex: number, statusId: string) {
    setColumns(prev =>
      prev.map((col, idx) => {
        if (idx !== colIndex) return col
        const has = col.statusIds.includes(statusId)
        return {
          ...col,
          statusIds: has ? col.statusIds.filter(id => id !== statusId) : [...col.statusIds, statusId],
        }
      }),
    )
  }

  function move(index: number, by: number) {
    const target = index + by
    if (target < 0 || target >= columns.length) return
    setColumns(prev => {
      const next = [...prev]
      ;[next[index], next[target]] = [next[target]!, next[index]!]
      return next
    })
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    const payload = columns.map(col => ({
      name: col.name.trim() || 'Column',
      statusIds: col.statusIds,
      wipLimit: col.wipLimit.trim() ? Math.max(1, Number(col.wipLimit)) : null,
    }))
    if (payload.some(c => !c.statusIds.length)) return
    const ok = await action.run(() => setBoardColumns(project.id, payload), 'Board columns saved.')
    if (ok) close()
  }

  async function resetToDefault() {
    const ok = await action.run(() => setBoardColumns(project.id, []), 'Reset to default workflow columns.')
    if (ok) close()
  }

  return (
    <Dialog title={`Board columns — ${project.name}`} close={close}>
      <form className="stack" onSubmit={save}>
        <p className="muted" style={{ fontSize: 12.5 }}>
          Map one or more workflow statuses into each board column and set optional WIP (work-in-progress) limits.
        </p>
        <Feedback value={action.feedback} />

        {columns.map((col, index) => (
          <div
            key={col.key}
            className="stack"
            style={{
              padding: 12,
              borderRadius: 10,
              border: '1px solid var(--line)',
              background: 'var(--bg-subtle, #f8fafc)',
              gap: 8,
            }}
          >
            <div className="row" style={{ gap: 8, alignItems: 'end' }}>
              <label className="grow">
                Column name
                <input
                  value={col.name}
                  required
                  onChange={e => updateColumn(index, { name: e.target.value })}
                />
              </label>
              <label style={{ width: 92 }}>
                WIP limit
                <input
                  type="number"
                  min={1}
                  max={500}
                  placeholder="None"
                  value={col.wipLimit}
                  onChange={e => updateColumn(index, { wipLimit: e.target.value })}
                />
              </label>
              <div className="actions">
                <button type="button" className="icon" disabled={index === 0} onClick={() => move(index, -1)} aria-label="Move column up">
                  <ArrowUp size={14} />
                </button>
                <button type="button" className="icon" disabled={index === columns.length - 1} onClick={() => move(index, 1)} aria-label="Move column down">
                  <ArrowDown size={14} />
                </button>
                {columns.length > 1 && (
                  <button
                    type="button"
                    className="icon"
                    onClick={() => setColumns(prev => prev.filter((_, i) => i !== index))}
                    aria-label="Remove column"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            </div>

            <div className="chip-bar" style={{ gap: 5 }}>
              {statuses.map(st => {
                const active = col.statusIds.includes(st.id)
                return (
                  <button
                    key={st.id}
                    type="button"
                    className={'filter-chip' + (active ? ' active' : '')}
                    style={active ? { borderColor: st.color, color: st.color, background: st.color + '16' } : undefined}
                    onClick={() => toggleStatus(index, st.id)}
                  >
                    <span className="status-dot" style={{ background: st.color }} />
                    {st.name}
                  </button>
                )
              })}
            </div>
            {col.statusIds.length === 0 && (
              <span style={{ fontSize: 11.5, color: 'var(--error)' }}>Select at least one status for this column.</span>
            )}
          </div>
        ))}

        {unmappedStatuses.length > 0 && (
          <div className="muted" style={{ fontSize: 12 }}>
            Unmapped statuses (hidden on board): {unmappedStatuses.map(s => s.name).join(', ')}
          </div>
        )}

        <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
          <button
            type="button"
            onClick={() =>
              setColumns(prev => [
                ...prev,
                {
                  key: 'col-' + Date.now(),
                  name: 'New column',
                  statusIds: unmappedStatuses[0] ? [unmappedStatuses[0].id] : statuses[0] ? [statuses[0].id] : [],
                  wipLimit: '',
                },
              ])
            }
          >
            <Plus size={14} /> Add column
          </button>
          <button type="button" disabled={action.pending} onClick={() => void resetToDefault()}>
            <RotateCcw size={14} /> Reset to workflow defaults
          </button>
          <div className="actions" style={{ marginLeft: 'auto' }}>
            <button type="button" onClick={close}>Cancel</button>
            <button
              className="primary"
              disabled={action.pending || columns.some(c => !c.statusIds.length || !c.name.trim())}
            >
              <Columns3 size={14} /> Save columns
            </button>
          </div>
        </div>
      </form>
    </Dialog>
  )
}
