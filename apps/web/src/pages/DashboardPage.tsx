import { useQuery } from '@tanstack/react-query'
import { CalendarClock, CheckCircle2, ClipboardList, Link2Off, TriangleAlert, UserX } from 'lucide-react'
import { useState } from 'react'
import { Avatar } from '../components/common/Avatar'
import { Empty, Feedback } from '../components/common/Feedback'
import { IssueTypeBadge } from '../components/common/IssueTypeBadge'
import { PriorityFlag } from '../components/common/PriorityFlag'
import { StatusBadge } from '../components/common/StatusBadge'
import { SelectField } from '../components/ui/SelectField'
import { issueTypeColors } from '../constants/task'
import { getDashboard } from '../services/planning/planning.api'
import { type Priority } from '../types/tasks'
import { type Workspace } from '../types/workspace'
import { readableDate } from '../utils/format'

const priorityColors: Record<Priority, string> = {
  CRITICAL: '#df2409',
  HIGH: '#db8709',
  MEDIUM: '#3361ff',
  LOW: '#8b93a7',
}

export function DashboardPage({ data }: { data: Workspace }) {
  const [listId, setListId] = useState('')
  const [days, setDays] = useState(14)
  const [hoveredDate, setHoveredDate] = useState<string | null>(null)

  const stats = useQuery({
    queryKey: ['dashboard', listId || 'all', days],
    queryFn: () => getDashboard(listId || undefined, days),
  })

  const d = stats.data
  const activeProjects = data.projects.filter(project => !project.archivedAt)
  const selectedProject = activeProjects.find(project => project.id === listId)
  const totalTasks = (d?.open ?? 0) + (d?.completed ?? 0)
  const maxTrend = Math.max(1, ...(d?.trend.flatMap(point => [point.count, point.created]) ?? [1]))
  const totalCompletedWindow = d?.trend.reduce((sum, p) => sum + p.count, 0) ?? 0
  const totalCreatedWindow = d?.trend.reduce((sum, p) => sum + p.created, 0) ?? 0
  const hoveredPoint = d?.trend.find(point => point.date === hoveredDate) ?? null
  const maxWorkload = Math.max(1, ...(d?.assigneeWorkload.map(item => item.open) ?? [1]))

  const ringRadius = 32
  const ringCirc = 2 * Math.PI * ringRadius
  const ringOffset = ringCirc * (1 - (d?.completionPct ?? 0) / 100)

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>{selectedProject ? `${selectedProject.name} (${selectedProject.key})` : 'Dashboard'}</h1>
          <p>
            {selectedProject
              ? 'Health, issue types, status flow, priority risk, and workload scoped to this project.'
              : 'Workspace health, issue types, workflow flow, priority risks, and delivery throughput.'}
          </p>
        </div>
        <div className="actions">
          <div style={{ minWidth: 210 }}>
            <SelectField
              ariaLabel="Filter dashboard by project"
              value={listId}
              searchable
              clearable
              clearLabel="All projects"
              placeholder="All workspace projects"
              options={activeProjects.map(project => ({
                value: project.id,
                label: `${project.name} (${project.key})`,
                color: project.color,
              }))}
              onChange={setListId}
            />
          </div>
          <div className="view-switch" role="group" aria-label="Trend window">
            {[7, 14, 30].map(window => (
              <button
                key={window}
                type="button"
                aria-pressed={days === window}
                onClick={() => setDays(window)}
              >
                {window}d
              </button>
            ))}
          </div>
        </div>
      </div>

      <Feedback value={stats.error?.message} />
      {stats.isPending && <Empty>Loading dashboard…</Empty>}

      {d && (
        <>
          <section className="dash-hero">
            <div className="dash-hero-main">
              <div className="dash-ring" aria-label={`${d.completionPct}% completed`}>
                <svg width="78" height="78" viewBox="0 0 78 78">
                  <circle cx="39" cy="39" r={ringRadius} fill="none" stroke="var(--line-subtle)" strokeWidth="7" />
                  <circle
                    cx="39"
                    cy="39"
                    r={ringRadius}
                    fill="none"
                    stroke="url(#dashRingGrad)"
                    strokeWidth="7"
                    strokeLinecap="round"
                    strokeDasharray={ringCirc}
                    strokeDashoffset={ringOffset}
                    transform="rotate(-90 39 39)"
                  />
                  <defs>
                    <linearGradient id="dashRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="var(--blue)" />
                      <stop offset="100%" stopColor="var(--purple)" />
                    </linearGradient>
                  </defs>
                </svg>
                <div className="dash-ring-value">{d.completionPct}%</div>
              </div>
              <div>
                <div className="dash-hero-title">
                  {totalTasks === 0
                    ? 'No active tasks yet'
                    : `${d.completed} of ${totalTasks} tasks completed`}
                </div>
                <div className="dash-hero-sub">
                  {d.open} open across {selectedProject ? 'this project' : `${activeProjects.length} active projects`}
                  {' · '}
                  {totalCompletedWindow} completed vs. {totalCreatedWindow} created in the last {days} days
                </div>
              </div>
            </div>
            <div className="dash-hero-pills">
              <div className="dash-callout">
                <CalendarClock size={14} color="var(--blue)" />
                <span>Due in 7d</span>
                <strong>{d.dueSoon}</strong>
              </div>
              <div className="dash-callout">
                <UserX size={14} color="var(--warning)" />
                <span>Unassigned</span>
                <strong>{d.unassigned}</strong>
              </div>
            </div>
          </section>

          <div className="summary-grid">
            {[
              {
                label: 'Open tasks',
                value: d.open,
                sub: `${d.dueSoon} due within 7 days`,
                Icon: ClipboardList,
                bg: 'var(--blue-50)',
                fg: 'var(--blue-700)',
              },
              {
                label: 'Overdue',
                value: d.overdue,
                sub: d.overdue > 0 ? 'Past target due date' : 'Nothing past due',
                Icon: TriangleAlert,
                bg: 'var(--error-200)',
                fg: 'var(--error)',
              },
              {
                label: 'Blocked',
                value: d.blocked,
                sub: d.blocked > 0 ? 'Waiting on dependencies' : 'No active blockers',
                Icon: Link2Off,
                bg: 'var(--orange-100)',
                fg: 'var(--orange-700)',
              },
              {
                label: 'Completed',
                value: d.completed,
                sub: `${totalCompletedWindow} finished in ${days}d`,
                Icon: CheckCircle2,
                bg: 'var(--green-200)',
                fg: 'var(--green-700)',
              },
            ].map(({ label, value, sub, Icon, bg, fg }) => (
              <div className="card metric" key={label}>
                <div className="metric-head">
                  <span className="metric-label">{label}</span>
                  <span className="metric-icon" style={{ background: bg, color: fg }}>
                    <Icon size={17} />
                  </span>
                </div>
                <strong>{value}</strong>
                <span className="metric-sub">{sub}</span>
              </div>
            ))}
          </div>

          <div className="settings-grid">
            <section className="card panel stack">
              <div className="dash-panel-head">
                <div>
                  <h2>Throughput over {days} days</h2>
                  <small>Daily tasks created vs. completed</small>
                </div>
                <div className="dash-legend">
                  <span className="dash-legend-item">
                    <span className="dash-legend-swatch" style={{ background: 'linear-gradient(180deg, var(--blue), var(--purple))' }} />
                    Completed ({totalCompletedWindow})
                  </span>
                  <span className="dash-legend-item">
                    <span className="dash-legend-swatch" style={{ background: 'var(--purple-200)' }} />
                    Created ({totalCreatedWindow})
                  </span>
                </div>
              </div>

              {hoveredPoint ? (
                <div className="dash-hover-chip">
                  {readableDate(hoveredPoint.date)}: {hoveredPoint.count} completed · {hoveredPoint.created} created
                </div>
              ) : (
                <div className="dash-hover-chip muted">Hover a day column to inspect counts</div>
              )}

              <div className="dash-chart-wrap">
                <div
                  className="dash-chart-bars"
                  style={{ gridTemplateColumns: `repeat(${d.trend.length}, minmax(4px, 1fr))` }}
                  role="img"
                  aria-label={d.trend.map(point => `${readableDate(point.date)}: ${point.count} completed, ${point.created} created`).join(', ')}
                >
                  {d.trend.map(point => (
                    <div
                      key={point.date}
                      className={'dash-day-col' + (hoveredDate === point.date ? ' active' : '')}
                      onMouseEnter={() => setHoveredDate(point.date)}
                      onMouseLeave={() => setHoveredDate(null)}
                      title={`${readableDate(point.date)} · ${point.count} completed · ${point.created} created`}
                    >
                      <div
                        className="dash-bar-created"
                        style={{ height: `${Math.max(3, Math.round((point.created / maxTrend) * 100))}%` }}
                      />
                      <div
                        className="dash-bar-completed"
                        style={{ height: `${Math.max(3, Math.round((point.count / maxTrend) * 100))}%` }}
                      />
                    </div>
                  ))}
                </div>
                <div className="dash-chart-axis">
                  <span>{readableDate(d.trend[0]!.date)}</span>
                  <span>{readableDate(d.trend[Math.floor(d.trend.length / 2)]!.date)}</span>
                  <span>{readableDate(d.trend[d.trend.length - 1]!.date)}</span>
                </div>
              </div>
            </section>

            <section className="card panel stack">
              <div className="dash-panel-head">
                <div>
                  <h2>Tasks by workflow status</h2>
                  <small>Distribution across all {totalTasks} active tasks</small>
                </div>
              </div>
              <div className="dash-list-rows">
                {data.statuses.map(status => {
                  const count = d.byStatus.find(item => item.id === status.id)?.count ?? 0
                  const pct = totalTasks > 0 ? Math.round((count / totalTasks) * 100) : 0
                  return (
                    <div className="dash-stat-row" key={status.id}>
                      <div className="row">
                        <StatusBadge status={status} />
                        <div className="actions" style={{ gap: 8 }}>
                          <small>{pct}%</small>
                          <strong style={{ fontVariantNumeric: 'tabular-nums' }}>{count}</strong>
                        </div>
                      </div>
                      <div className="dash-bar-track">
                        <div className="dash-bar-fill" style={{ width: `${pct}%`, background: status.color }} />
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>

            <section className="card panel stack">
              <div className="dash-panel-head">
                <div>
                  <h2>Open tasks by priority</h2>
                  <small>Urgency mix across {d.open} open tasks</small>
                </div>
              </div>
              {d.open > 0 && (
                <div className="dash-stacked-bar" aria-hidden="true">
                  {d.byPriority.map(({ priority, count }) =>
                    count > 0 ? (
                      <div
                        key={priority}
                        style={{
                          width: `${(count / d.open) * 100}%`,
                          background: priorityColors[priority],
                        }}
                      />
                    ) : null,
                  )}
                </div>
              )}
                  <div className="dash-list-rows">
                {d.byPriority.map(({ priority, count }) => {
                  const pct = d.open > 0 ? Math.round((count / d.open) * 100) : 0
                  return (
                    <div className="dash-stat-row" key={priority}>
                      <div className="row">
                        <PriorityFlag priority={priority} />
                        <div className="actions" style={{ gap: 8 }}>
                          <small>{pct}%</small>
                          <strong style={{ fontVariantNumeric: 'tabular-nums' }}>{count}</strong>
                        </div>
                      </div>
                      <div className="dash-bar-track">
                        <div className="dash-bar-fill" style={{ width: `${pct}%`, background: priorityColors[priority] }} />
                      </div>
                    </div>
                  )
                })}
              </div>
              {!!d.byIssueType?.length && (
                <div className="stack separated" style={{ gap: 8 }}>
                  <div className="row">
                    <h3 style={{ fontSize: 12.5 }}>Issues by type</h3>
                    <small>{totalTasks} total</small>
                  </div>
                  <div className="dash-list-rows">
                    {d.byIssueType.map(({ issueType, count }) => {
                      const pct = totalTasks > 0 ? Math.round((count / totalTasks) * 100) : 0
                      return (
                        <div className="dash-stat-row" key={issueType}>
                          <div className="row">
                            <IssueTypeBadge type={issueType} />
                            <div className="actions" style={{ gap: 8 }}>
                              <small>{pct}%</small>
                              <strong style={{ fontVariantNumeric: 'tabular-nums' }}>{count}</strong>
                            </div>
                          </div>
                          <div className="dash-bar-track">
                            <div className="dash-bar-fill" style={{ width: `${pct}%`, background: issueTypeColors[issueType] }} />
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}
            </section>

            <section className="card panel stack">
              <div className="dash-panel-head">
                <div>
                  <h2>Team workload & overdue watch</h2>
                  <small>Open assignments and overdue items per teammate</small>
                </div>
              </div>
              {!d.assigneeWorkload.length && <p className="muted">No open tasks right now.</p>}
              <div className="dash-list-rows">
                {d.assigneeWorkload.map(row => {
                  const pct = Math.round((row.open / maxWorkload) * 100)
                  return (
                    <div className="dash-stat-row" key={row.id ?? 'unassigned'}>
                      <div className="row">
                        <div className="actions">
                          <Avatar name={row.name} size={24} />
                          <strong>{row.name}</strong>
                        </div>
                        <div className="actions" style={{ gap: 6 }}>
                          <span className="pill">{row.open} open</span>
                          {row.overdue > 0 ? (
                            <span className="pill" style={{ background: 'var(--error-200)', color: 'var(--error)' }}>
                              {row.overdue} overdue
                            </span>
                          ) : (
                            <span className="pill" style={{ background: 'var(--green-50)', color: 'var(--green-700)' }}>
                              On track
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="dash-bar-track">
                        <div
                          className="dash-bar-fill"
                          style={{
                            width: `${pct}%`,
                            background: row.overdue > 0 ? 'var(--error)' : 'var(--blue)',
                          }}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>
          </div>
        </>
      )}
    </>
  )
}
