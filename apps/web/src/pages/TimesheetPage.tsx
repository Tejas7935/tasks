import { useQuery } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight, Clock, Plus } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Avatar } from '../components/common/Avatar'
import { Dialog } from '../components/common/Dialog'
import { Empty, Feedback } from '../components/common/Feedback'
import { IssueTypeIcon } from '../components/common/IssueTypeBadge'
import { DatePicker } from '../components/ui/DatePicker'
import { SelectField } from '../components/ui/SelectField'
import { useAction } from '../hooks/useAction'
import { addWorklog, findTasks, getTimesheet } from '../services/tasks/tasks.api'
import { type Workspace } from '../types/workspace'
import { addDaysIso, formatDuration, readableDate, todayIn } from '../utils/format'

function mondayOf(iso: string) {
  const d = new Date(iso + 'T00:00:00Z')
  const offset = (d.getUTCDay() + 6) % 7
  return addDaysIso(iso, -offset)
}

export function TimesheetPage({ data, openTask }: { data: Workspace; openTask: (id: string) => void }) {
  const action = useAction()
  const today = todayIn(data.actor.timezone)
  const [weekStart, setWeekStart] = useState(() => mondayOf(today))
  const [projectId, setProjectId] = useState('')
  const [userId, setUserId] = useState('')
  const [logModal, setLogModal] = useState(false)
  const [logTaskId, setLogTaskId] = useState('')
  const [logDate, setLogDate] = useState(today)
  const [logHours, setLogHours] = useState('1')
  const [logMinutes, setLogMinutes] = useState('0')
  const [logNote, setLogNote] = useState('')

  const weekEnd = addDaysIso(weekStart, 6)
  const sheetQuery = useQuery({
    queryKey: ['timesheet', weekStart, weekEnd, projectId, userId],
    queryFn: () =>
      getTimesheet({
        startDate: weekStart,
        endDate: weekEnd,
        projectId: projectId || undefined,
        userId: userId || undefined,
      }),
  })

  const issueOptionsQuery = useQuery({
    queryKey: ['timesheet-issues'],
    queryFn: () => findTasks(''),
    enabled: logModal,
  })

  const activeProjects = data.projects.filter(p => !p.archivedAt)
  const sheet = sheetQuery.data
  const uniqueIssuesCount = new Set(sheet?.entries.map(e => e.task.id) ?? []).size
  const uniqueUsersCount = new Set(sheet?.entries.map(e => e.user.id) ?? []).size
  const daysLoggedCount = sheet ? sheet.days.filter(d => (sheet.totalsByDay[d] ?? 0) > 0).length : 0
  const avgDaily = daysLoggedCount > 0 && sheet ? Math.round(sheet.grandTotalMinutes / daysLoggedCount) : 0

  function openLogDialog(prefillTaskId = '', prefillDate = today) {
    setLogTaskId(prefillTaskId)
    setLogDate(prefillDate)
    setLogHours('1')
    setLogMinutes('0')
    setLogNote('')
    setLogModal(true)
  }

  async function submitLog(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const totalMinutes = (Number(logHours) || 0) * 60 + (Number(logMinutes) || 0)
    if (!logTaskId || totalMinutes <= 0) return
    const ok = await action.run(
      () => addWorklog(logTaskId, { minutes: totalMinutes, loggedOn: logDate, note: logNote.trim() }),
      `Logged ${formatDuration(totalMinutes)}.`,
    )
    if (ok) setLogModal(false)
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Timesheet</h1>
          <p>Weekly time tracking across Projects, Issues, and Team Contributors.</p>
        </div>
        <div className="actions">
          <div className="actions" style={{ gap: 4 }}>
            <button
              type="button"
              className="icon"
              aria-label="Previous week"
              onClick={() => setWeekStart(addDaysIso(weekStart, -7))}
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              onClick={() => setWeekStart(mondayOf(today))}
            >
              {readableDate(weekStart)} – {readableDate(weekEnd)}
            </button>
            <button
              type="button"
              className="icon"
              aria-label="Next week"
              onClick={() => setWeekStart(addDaysIso(weekStart, 7))}
            >
              <ChevronRight size={16} />
            </button>
          </div>
          <div style={{ minWidth: 180 }}>
            <SelectField
              ariaLabel="Filter timesheet by project"
              value={projectId}
              searchable
              clearable
              clearLabel="All projects"
              placeholder="All projects"
              options={activeProjects.map(p => ({ value: p.id, label: `${p.name} (${p.key})`, color: p.color }))}
              onChange={setProjectId}
            />
          </div>
          <div style={{ minWidth: 170 }}>
            <SelectField
              ariaLabel="Filter timesheet by teammate"
              value={userId}
              searchable
              clearable
              clearLabel="All teammates"
              placeholder="All teammates"
              options={data.users.map(u => ({ value: u.id, label: u.name, sublabel: u.email, avatarName: u.name }))}
              onChange={setUserId}
            />
          </div>
          <button type="button" className="primary" onClick={() => openLogDialog()}>
            <Plus size={15} strokeWidth={2.5} /> Log time
          </button>
        </div>
      </div>

      <Feedback value={action.feedback || sheetQuery.error?.message} />

      <div className="summary-grid">
        <div className="card metric">
          <div className="metric-head">
            <span className="metric-label">Total logged</span>
            <span className="metric-icon" style={{ background: 'var(--blue-50)', color: 'var(--blue-700)' }}>
              <Clock size={17} />
            </span>
          </div>
          <strong>{sheet ? formatDuration(sheet.grandTotalMinutes) : '—'}</strong>
          <span className="metric-sub">{readableDate(weekStart)} – {readableDate(weekEnd)}</span>
        </div>
        <div className="card metric">
          <span className="metric-label">Active issues</span>
          <strong>{uniqueIssuesCount}</strong>
          <span className="metric-sub">Issues with logged time</span>
        </div>
        <div className="card metric">
          <span className="metric-label">Contributors</span>
          <strong>{uniqueUsersCount}</strong>
          <span className="metric-sub">Team members logging time</span>
        </div>
        <div className="card metric">
          <span className="metric-label">Daily average</span>
          <strong>{formatDuration(avgDaily)}</strong>
          <span className="metric-sub">Across {daysLoggedCount || 0} active days</span>
        </div>
      </div>

      {sheetQuery.isPending ? (
        <Empty>Loading weekly timesheet…</Empty>
      ) : sheet && sheet.entries.length > 0 ? (
        <div className="table-card">
          <div className="table-wrap" tabIndex={0} role="region" aria-label="Weekly timesheet">
            <table className="timesheet-table">
              <thead>
                <tr>
                  <th>Issue &amp; Contributor</th>
                  {sheet.days.map(day => (
                    <th key={day} className={day === today ? 'today-col' : undefined}>
                      <div>{readableDate(day, { weekday: 'short' })}</div>
                      <small style={{ fontWeight: 500 }}>{readableDate(day, { month: 'short', day: 'numeric' })}</small>
                    </th>
                  ))}
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                {sheet.entries.map(row => (
                  <tr key={`${row.user.id}:${row.task.id}`}>
                    <th>
                      <div className="stack" style={{ gap: 4 }}>
                        <div className="actions nowrap" style={{ gap: 6 }}>
                          <IssueTypeIcon type={row.task.issueType} size={13} />
                          <span className="issue-key-chip">{row.task.issueKey}</span>
                          <button type="button" className="task-name" onClick={() => openTask(row.task.issueKey)}>
                            {row.task.title}
                          </button>
                        </div>
                        <div className="actions" style={{ gap: 6 }}>
                          <Avatar name={row.user.name} size={18} />
                          <small>{row.user.name}</small>
                        </div>
                      </div>
                    </th>
                    {sheet.days.map(day => {
                      const mins = row.daily[day] ?? 0
                      return (
                        <td key={day} className={day === today ? 'today-col' : undefined}>
                          <button
                            type="button"
                            className={'timesheet-cell-btn' + (!mins ? ' empty' : '')}
                            title={`Log time on ${row.task.issueKey} for ${readableDate(day)}`}
                            onClick={() => openLogDialog(row.task.id, day)}
                          >
                            {mins > 0 ? formatDuration(mins) : '—'}
                          </button>
                        </td>
                      )
                    })}
                    <td>
                      <strong>{formatDuration(row.totalMinutes)}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="timesheet-foot">
                  <td>Daily totals</td>
                  {sheet.days.map(day => (
                    <td key={day} className={day === today ? 'today-col' : undefined}>
                      {formatDuration(sheet.totalsByDay[day] ?? 0)}
                    </td>
                  ))}
                  <td>{formatDuration(sheet.grandTotalMinutes)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      ) : (
        <Empty>
          <Clock size={28} />
          <h2>No time logged this week</h2>
          <p>Log work directly on any issue or click Log time to record hours for {readableDate(weekStart)} – {readableDate(weekEnd)}.</p>
          <button type="button" className="primary" onClick={() => openLogDialog()}>
            <Plus size={15} /> Log time
          </button>
        </Empty>
      )}

      {logModal && (
        <Dialog title="Log time" close={() => setLogModal(false)}>
          <form className="stack" onSubmit={submitLog}>
            <div className="task-field">
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-2)' }}>Issue *</span>
              <SelectField
                ariaLabel="Issue"
                searchable
                placeholder="Select an issue…"
                searchPlaceholder="Search by key or title…"
                options={(issueOptionsQuery.data?.items ?? []).map(item => ({
                  value: item.id,
                  label: `${item.issueKey} · ${item.title}`,
                  sublabel: `${item.project.name} · ${item.status.name}`,
                  color: item.project.color,
                }))}
                value={logTaskId}
                onChange={setLogTaskId}
              />
            </div>
            <div className="form-grid">
              <label>
                Hours
                <input type="number" min="0" max="24" value={logHours} onChange={e => setLogHours(e.target.value)} />
              </label>
              <label>
                Minutes
                <input type="number" min="0" max="59" value={logMinutes} onChange={e => setLogMinutes(e.target.value)} />
              </label>
            </div>
            <div className="task-field">
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-2)' }}>Date</span>
              <DatePicker value={logDate} onChange={d => setLogDate(d || today)} />
            </div>
            <label>
              Work description
              <input value={logNote} onChange={e => setLogNote(e.target.value)} placeholder="Notes about work completed…" />
            </label>
            <div className="modal-footer">
              <button type="button" onClick={() => setLogModal(false)}>Cancel</button>
              <button
                type="submit"
                className="primary"
                disabled={!logTaskId || ((Number(logHours) || 0) * 60 + (Number(logMinutes) || 0)) <= 0 || action.pending}
              >
                Log time
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  )
}
