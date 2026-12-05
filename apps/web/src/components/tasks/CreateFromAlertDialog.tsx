import { Activity, Bug } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useAction } from '../../hooks/useAction'
import { createBugFromAlert } from '../../services/tasks/tasks.api'
import type { MonitoringProvider, Workspace } from '../../types/workspace'
import { hasProjectPermission } from '../../utils/permissions'
import { Dialog } from '../common/Dialog'
import { Feedback } from '../common/Feedback'
import { SelectField } from '../ui/SelectField'

export function CreateFromAlertDialog({
  data,
  defaultProjectId,
  onCreated,
  close,
}: {
  data: Workspace
  defaultProjectId?: string
  onCreated: (issueKey: string) => void
  close: () => void
}) {
  const action = useAction()
  const availableProjects = data.projects.filter(
    p => !p.archivedAt && hasProjectPermission(data, p, 'CREATE_ISSUES'),
  )
  const [projectId, setProjectId] = useState(defaultProjectId ?? availableProjects[0]?.id ?? '')
  const [provider, setProvider] = useState<MonitoringProvider>('SENTRY')
  const [title, setTitle] = useState('')
  const [externalIssueId, setExternalIssueId] = useState('')
  const [externalUrl, setExternalUrl] = useState('')
  const [environment, setEnvironment] = useState('production')
  const [releaseVersion, setReleaseVersion] = useState('')
  const [level, setLevel] = useState<'fatal' | 'error' | 'warning'>('error')
  const [culprit, setCulprit] = useState('')
  const [occurrenceCount, setOccurrenceCount] = useState('1')
  const [affectedUsers, setAffectedUsers] = useState('1')
  const [stackTrace, setStackTrace] = useState('')
  const [assigneeId, setAssigneeId] = useState('')

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!projectId || !title.trim()) return
    const res = await action.run(
      () =>
        createBugFromAlert({
          projectId,
          provider,
          title: title.trim(),
          ...(externalIssueId.trim() ? { externalIssueId: externalIssueId.trim() } : {}),
          ...(externalUrl.trim() ? { externalUrl: externalUrl.trim() } : {}),
          environment: environment.trim() || null,
          releaseVersion: releaseVersion.trim() || null,
          level,
          culprit: culprit.trim() || null,
          occurrenceCount: Math.max(1, Number(occurrenceCount) || 1),
          affectedUsers: Math.max(1, Number(affectedUsers) || 1),
          stackTrace,
          assigneeId: assigneeId || null,
        }),
      'Bug created from stack trace.',
    )
    if (res) {
      close()
      onCreated(res.issueKey)
    }
  }

  return (
    <Dialog title="Create Bug from Stack Trace" close={close} wide>
      <form className="stack" onSubmit={submit}>
        <p className="muted" style={{ fontSize: 12.5 }}>
          Creates a pre-filled <strong>BUG</strong> with formatted stack trace, affected release, and frequency metrics. Providing the external Sentry Issue ID enables automatic resolve sync when the Bug closes.
        </p>

        <Feedback value={action.feedback} />

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
          <label>
            Project *
            <SelectField
              ariaLabel="Target project"
              value={projectId}
              options={availableProjects.map(p => ({ value: p.id, label: `${p.key} · ${p.name}`, color: p.color }))}
              onChange={setProjectId}
            />
          </label>
          <label>
            Source provider
            <SelectField
              ariaLabel="Monitoring provider"
              value={provider}
              options={[
                { value: 'SENTRY', label: 'Sentry' },
                { value: 'DATADOG', label: 'Datadog' },
                { value: 'LOGROCKET', label: 'LogRocket' },
              ]}
              onChange={v => setProvider(v as MonitoringProvider)}
            />
          </label>
          <label>
            Severity level
            <SelectField
              ariaLabel="Severity level"
              value={level}
              options={[
                { value: 'fatal', label: 'Fatal (Critical)' },
                { value: 'error', label: 'Error (High)' },
                { value: 'warning', label: 'Warning (Medium)' },
              ]}
              onChange={v => setLevel(v as 'fatal' | 'error' | 'warning')}
            />
          </label>
        </div>

        <label>
          Error summary / message *
          <input
            value={title}
            onChange={e => setTitle(e.target.value)}
            placeholder="e.g. TypeError: Cannot read properties of undefined (reading 'id')"
            required
            autoFocus
          />
        </label>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 }}>
          <label>
            Affected release
            <input value={releaseVersion} onChange={e => setReleaseVersion(e.target.value)} placeholder="e.g. v2.4.1" />
          </label>
          <label>
            Environment
            <input value={environment} onChange={e => setEnvironment(e.target.value)} placeholder="production" />
          </label>
          <label>
            Occurrences
            <input type="number" min={1} value={occurrenceCount} onChange={e => setOccurrenceCount(e.target.value)} />
          </label>
          <label>
            Users affected
            <input type="number" min={1} value={affectedUsers} onChange={e => setAffectedUsers(e.target.value)} />
          </label>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
          <label>
            External Alert ID (optional, for deduplication &amp; sync)
            <input value={externalIssueId} onChange={e => setExternalIssueId(e.target.value)} placeholder="e.g. 4829104" />
          </label>
          <label>
            External Alert URL (optional)
            <input type="url" value={externalUrl} onChange={e => setExternalUrl(e.target.value)} placeholder="https://sentry.io/organizations/.../issues/4829104/" />
          </label>
          <label>
            Culprit / location (optional)
            <input value={culprit} onChange={e => setCulprit(e.target.value)} placeholder="POST /api/v1/checkout" />
          </label>
          <label>
            Assignee (optional)
            <SelectField
              ariaLabel="Assignee"
              clearable
              clearLabel="Unassigned"
              placeholder="Unassigned"
              value={assigneeId}
              options={data.users.map(u => ({ value: u.id, label: u.name, sublabel: u.email, avatarName: u.name }))}
              onChange={setAssigneeId}
            />
          </label>
        </div>

        <label>
          Stack trace
          <textarea
            rows={6}
            value={stackTrace}
            onChange={e => setStackTrace(e.target.value)}
            placeholder="Paste exception stack trace frames here..."
            style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 12 }}
          />
        </label>

        <div className="actions">
          <button type="button" onClick={close}>Cancel</button>
          <button className="primary" disabled={action.pending || !projectId || !title.trim()}>
            <Bug size={14} /> Create Bug <Activity size={13} />
          </button>
        </div>
      </form>
    </Dialog>
  )
}
