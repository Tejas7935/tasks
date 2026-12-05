import { Activity, ArrowUpRight, CheckCircle2, ChevronDown, ChevronRight, Copy, RefreshCw, Users } from 'lucide-react'
import { useState } from 'react'
import type { Action } from '../../hooks/useAction'
import { resolveMonitoringAlert } from '../../services/tasks/tasks.api'
import type { MonitoringAlertRef } from '../../types/tasks'
import { readableDate } from '../../utils/format'

const providerNames: Record<string, string> = {
  SENTRY: 'Sentry',
  DATADOG: 'Datadog',
  LOGROCKET: 'LogRocket',
}

export function MonitoringAlertCard({
  taskId,
  alerts,
  canTransition,
  action,
}: {
  taskId: string
  alerts: MonitoringAlertRef[]
  canTransition: boolean
  action: Action
}) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})

  if (!alerts.length) return null

  return (
    <section className="card panel stack" style={{ gap: 12 }}>
      <div className="row">
        <div className="section-title">
          <Activity size={15} color="var(--accent)" />
          <h2>Error Monitoring &amp; Stack Traces ({alerts.length})</h2>
        </div>
      </div>

      {alerts.map(alert => {
        const providerLabel = providerNames[alert.provider] ?? alert.provider
        const isResolved = alert.externalStatus === 'RESOLVED'
        const isStackOpen = expanded[alert.id] ?? true

        return (
          <div
            key={alert.id}
            className="stack"
            style={{
              padding: 13,
              borderRadius: 11,
              border: '1px solid var(--line-subtle)',
              background: '#f8fafc',
              gap: 10,
            }}
          >
            <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
              <div className="actions" style={{ flexWrap: 'wrap', gap: 6 }}>
                <strong style={{ fontSize: 13 }}>{providerLabel}</strong>
                {alert.externalShortId && <span className="issue-key-chip">{alert.externalShortId}</span>}
                <span
                  className="pill"
                  style={
                    isResolved
                      ? { background: '#f0fdf4', borderColor: '#bbf7d0', color: '#166534' }
                      : { background: '#fef2f2', borderColor: '#fecaca', color: '#b91c1c' }
                  }
                >
                  {isResolved ? <CheckCircle2 size={11} /> : <Activity size={11} />}
                  {isResolved ? 'Resolved' : 'Unresolved'}
                </span>
                {alert.environment && <span className="pill">{alert.environment}</span>}
                {alert.releaseVersion && <span className="sprint-pill">Release {alert.releaseVersion}</span>}
              </div>

              <div className="actions" style={{ gap: 6 }}>
                {!isResolved && canTransition && (
                  <button
                    type="button"
                    disabled={action.pending}
                    onClick={() =>
                      void action.run(
                        () => resolveMonitoringAlert(taskId, alert.id),
                        `Synced resolution to ${providerLabel}.`,
                      )
                    }
                  >
                    <RefreshCw size={12} /> Sync resolve
                  </button>
                )}
                {alert.externalUrl && (
                  <a
                    href={alert.externalUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="button"
                    style={{ minHeight: 28, padding: '0 9px', fontSize: 12 }}
                  >
                    Open in {providerLabel} <ArrowUpRight size={13} />
                  </a>
                )}
              </div>
            </div>

            <div className="actions" style={{ flexWrap: 'wrap', gap: 10, fontSize: 12, color: 'var(--ink-2)' }}>
              <span>
                <strong>{alert.occurrenceCount.toLocaleString()}</strong> {alert.occurrenceCount === 1 ? 'event' : 'events'}
              </span>
              <span className="actions" style={{ gap: 4 }}>
                <Users size={12} /> <strong>{alert.affectedUsers.toLocaleString()}</strong> affected
              </span>
              {alert.culprit && (
                <code
                  style={{
                    fontSize: 11.5,
                    padding: '1px 6px',
                    borderRadius: 5,
                    background: '#e2e8f0',
                    color: '#334155',
                  }}
                >
                  {alert.culprit}
                </code>
              )}
              <span className="muted">Last seen {readableDate(alert.lastSeenAt.slice(0, 10))}</span>
              {alert.lastSyncedAt && (
                <span className="muted">· Synced {readableDate(alert.lastSyncedAt.slice(0, 10))}</span>
              )}
            </div>

            {alert.syncError && (
              <p className="feedback" style={{ margin: 0 }}>
                Auto-resolve sync note: {alert.syncError}
              </p>
            )}

            {alert.stackTrace && (
              <div className="stack" style={{ gap: 6 }}>
                <div className="row">
                  <button
                    type="button"
                    className="ghost"
                    style={{ minHeight: 24, padding: '0 6px', fontSize: 12 }}
                    onClick={() => setExpanded(prev => ({ ...prev, [alert.id]: !isStackOpen }))}
                  >
                    {isStackOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                    Stack trace
                  </button>
                  <button
                    type="button"
                    className="ghost"
                    style={{ minHeight: 24, padding: '0 8px', fontSize: 11.5 }}
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(alert.stackTrace)
                        action.setFeedback('Stack trace copied.', 'success')
                      } catch {
                        action.setFeedback('Unable to copy stack trace.', 'error', true)
                      }
                    }}
                  >
                    <Copy size={12} /> Copy trace
                  </button>
                </div>
                {isStackOpen && (
                  <pre
                    style={{
                      margin: 0,
                      padding: '10px 12px',
                      borderRadius: 9,
                      background: '#0f172a',
                      color: '#e2e8f0',
                      fontSize: 11.5,
                      lineHeight: 1.5,
                      maxHeight: 220,
                      overflow: 'auto',
                      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                    }}
                  >
                    {alert.stackTrace}
                  </pre>
                )}
              </div>
            )}
          </div>
        )
      })}
    </section>
  )
}
