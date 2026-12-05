import { Clock, Plus, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Avatar } from '../../components/common/Avatar'
import { Empty, Feedback } from '../../components/common/Feedback'
import { DatePicker } from '../../components/ui/DatePicker'
import { useAction } from '../../hooks/useAction'
import { addWorklog, removeWorklog } from '../../services/tasks/tasks.api'
import { type TaskDetails } from '../../types/tasks'
import { type Workspace } from '../../types/workspace'
import { formatDuration, readableDate, todayIn } from '../../utils/format'

export function WorklogsPanel({ task, data }: { task: TaskDetails; data: Workspace }) {
  const action = useAction()
  const [hours, setHours] = useState('1')
  const [mins, setMins] = useState('0')
  const [loggedOn, setLoggedOn] = useState(() => todayIn(data.actor.timezone))
  const [note, setNote] = useState('')

  const totalLogged = task.worklogs.reduce((sum, item) => sum + item.minutes, 0)
  const estimate = task.estimatedMinutes ?? 0
  const pct = estimate > 0 ? Math.min(100, Math.round((totalLogged / estimate) * 100)) : 0
  const canLog = task.canEdit && !task.archivedAt

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const totalMinutes = (Number(hours) || 0) * 60 + (Number(mins) || 0)
    if (totalMinutes <= 0) {
      action.setFeedback('Enter at least 1 minute to log.')
      return
    }
    const ok = await action.run(
      () => addWorklog(task.id, { minutes: totalMinutes, loggedOn, note: note.trim() }),
      `Logged ${formatDuration(totalMinutes)}.`,
    )
    if (ok) {
      setNote('')
      setHours('0')
      setMins('30')
    }
  }

  function applyPreset(totalMinutes: number) {
    setHours(String(Math.floor(totalMinutes / 60)))
    setMins(String(totalMinutes % 60))
  }

  return (
    <div className="stack">
      <div className="item stack" style={{ gap: 8 }}>
        <div className="row">
          <div className="actions">
            <Clock size={15} color="var(--blue)" />
            <strong>Time tracking</strong>
          </div>
          <span className="pill">
            {formatDuration(totalLogged)} logged{estimate > 0 ? ` / ${formatDuration(estimate)} est.` : ''}
          </span>
        </div>
        {estimate > 0 && (
          <div className="subtask-progress">
            <div className="subtask-progress-track">
              <div
                className="subtask-progress-fill"
                style={{
                  width: `${pct}%`,
                  background: totalLogged > estimate ? 'var(--warning)' : 'var(--blue)',
                }}
              />
            </div>
            <small>{pct}%</small>
          </div>
        )}
      </div>

      {canLog && (
        <form className="item stack" style={{ gap: 10 }} onSubmit={submit}>
          <div className="row">
            <strong style={{ fontSize: 12.5 }}>Log time</strong>
            <div className="actions" style={{ gap: 4 }}>
              {[
                { label: '15m', m: 15 },
                { label: '30m', m: 30 },
                { label: '1h', m: 60 },
                { label: '2h', m: 120 },
              ].map(preset => (
                <button
                  key={preset.label}
                  type="button"
                  className="ghost"
                  style={{ minHeight: 24, padding: '0 7px', fontSize: 11.5 }}
                  onClick={() => applyPreset(preset.m)}
                >
                  +{preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="form-grid">
            <label>
              Hours
              <input type="number" min="0" max="24" value={hours} onChange={e => setHours(e.target.value)} />
            </label>
            <label>
              Minutes
              <input type="number" min="0" max="59" value={mins} onChange={e => setMins(e.target.value)} />
            </label>
          </div>

          <div className="task-field">
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-2)' }}>Date worked</span>
            <DatePicker value={loggedOn} onChange={val => setLoggedOn(val || todayIn(data.actor.timezone))} />
          </div>

          <label>
            Work description
            <input value={note} onChange={e => setNote(e.target.value)} placeholder="What did you work on?" maxLength={1000} />
          </label>

          <button type="submit" className="primary" disabled={action.pending}>
            <Plus size={14} /> Log time
          </button>
        </form>
      )}

      <Feedback value={action.feedback} />

      {!task.worklogs.length && <Empty>No worklogs recorded on this issue yet.</Empty>}

      {task.worklogs.map(entry => {
        const canDelete = data.actor.role === 'OWNER' || entry.userId === data.actor.id
        return (
          <div className="item stack" style={{ gap: 6 }} key={entry.id}>
            <div className="row">
              <div className="actions">
                <Avatar name={entry.user.name} size={22} />
                <strong style={{ fontSize: 12.5 }}>{entry.user.name}</strong>
                <small>{readableDate(entry.loggedOn)}</small>
              </div>
              <div className="actions nowrap" style={{ gap: 6 }}>
                <span className="pill" style={{ background: 'var(--blue-50)', color: 'var(--blue-700)' }}>
                  {formatDuration(entry.minutes)}
                </span>
                {canDelete && (
                  <button
                    type="button"
                    className="icon"
                    style={{ width: 24, minWidth: 24, height: 24, minHeight: 24 }}
                    aria-label="Delete worklog"
                    disabled={action.pending}
                    onClick={() => void action.run(() => removeWorklog(task.id, entry.id), 'Worklog removed.')}
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            </div>
            {entry.note && <p style={{ fontSize: 12.5, color: 'var(--ink-2)' }}>{entry.note}</p>}
          </div>
        )
      })}
    </div>
  )
}
