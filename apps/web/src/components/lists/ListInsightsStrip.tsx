import { useQuery } from '@tanstack/react-query'
import { getDashboard } from '../../services/planning/planning.api'
import { type Status } from '../../types/workspace'

const DONUT_SIZE = 68
const STROKE = 9
const RADIUS = DONUT_SIZE / 2 - 6
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

export function ListInsightsStrip({ projectId, statuses }: { projectId: string; statuses: Status[] }) {
  const query = useQuery({
    queryKey: ['dashboard', projectId],
    queryFn: () => getDashboard(projectId, 14),
  })

  const data = query.data
  const segments = statuses
    .map(status => ({
      id: status.id,
      name: status.name,
      color: status.color,
      value: data?.byStatus.find(row => row.id === status.id)?.count ?? 0,
    }))
    .filter(seg => seg.value > 0)

  const totalSeg = segments.reduce((sum, seg) => sum + seg.value, 0)
  let runningOffset = 0
  const arcs = segments.map(seg => {
    const len = totalSeg > 0 ? (seg.value / totalSeg) * CIRCUMFERENCE : 0
    const offset = runningOffset
    runningOffset += len
    return { ...seg, len, offset }
  })

  const trend = data?.trend ?? []
  const maxTrend = Math.max(1, ...trend.map(point => point.count))
  const totalClosed14 = trend.reduce((sum, point) => sum + point.count, 0)
  const polyline = trend.length
    ? trend
        .map((point, index) => {
          const x = trend.length === 1 ? 60 : (index / (trend.length - 1)) * 120
          const y = 34 - (point.count / maxTrend) * 28
          return `${x.toFixed(1)},${y.toFixed(1)}`
        })
        .join(' ')
    : '0,34 120,34'

  return (
    <div className="insights-strip" aria-label="Project insights">
      <div className="insights-card">
        <div className="donut-wrap">
          <svg
            width={DONUT_SIZE}
            height={DONUT_SIZE}
            viewBox={`0 0 ${DONUT_SIZE} ${DONUT_SIZE}`}
            style={{ transform: 'rotate(-90deg)' }}
            aria-hidden="true"
          >
            <circle cx={DONUT_SIZE / 2} cy={DONUT_SIZE / 2} r={RADIUS} fill="none" stroke="var(--surface)" strokeWidth={STROKE} />
            {arcs.map(arc => (
              <circle
                key={arc.id}
                cx={DONUT_SIZE / 2}
                cy={DONUT_SIZE / 2}
                r={RADIUS}
                fill="none"
                stroke={arc.color}
                strokeWidth={STROKE}
                strokeDasharray={`${arc.len} ${Math.max(0, CIRCUMFERENCE - arc.len)}`}
                strokeDashoffset={-arc.offset}
              />
            ))}
          </svg>
          <div className="donut-center">{data ? `${data.completionPct}%` : '—'}</div>
        </div>
        <div className="legend-list">
          <span className="insights-label">Issues by status</span>
          {!segments.length && <small>No active issues yet</small>}
          {segments.slice(0, 4).map(seg => (
            <div className="legend-row" key={seg.id}>
              <span className="legend-dot" style={{ background: seg.color }} />
              <span className="grow" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{seg.name}</span>
              <span className="legend-count">{seg.value}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="insights-card col">
        <span className="insights-label">Overdue</span>
        <span className={'insights-big' + ((data?.overdue ?? 0) > 0 ? ' danger' : '')}>
          {data ? data.overdue : '—'}
        </span>
        <small>
          {data ? `${data.blocked} blocked · ${data.open} open` : 'Loading metrics…'}
        </small>
      </div>

      <div className="insights-card col">
        <span className="insights-label">14-day completions</span>
        <svg width="100%" height="38" viewBox="0 0 120 38" preserveAspectRatio="none" aria-hidden="true">
          <polyline
            points={polyline}
            fill="none"
            stroke="var(--green-700)"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <small>{data ? `${totalClosed14} completed · last 14d` : 'Loading trend…'}</small>
      </div>
    </div>
  )
}
