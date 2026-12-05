import { Activity, ChevronDown, ChevronRight, CloudDownload, Copy, Pencil, Play, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useAction } from '../../hooks/useAction'
import {
  createMonitoringIntegration,
  deleteMonitoringIntegration,
  listSentryProjects,
  syncSentryIntegration,
  testMonitoringIntegration,
  updateMonitoringIntegration,
} from '../../services/workspace/workflow.api'
import type { MonitoringIntegrationDef, MonitoringProvider, Workspace } from '../../types/workspace'
import { when } from '../../utils/format'
import { workspaceOrigin } from '../../utils/url'
import { Feedback } from '../common/Feedback'
import { SelectField } from '../ui/SelectField'

const providerOptions: { value: MonitoringProvider; label: string; color: string }[] = [
  { value: 'SENTRY', label: 'Sentry', color: '#362d59' },
  { value: 'DATADOG', label: 'Datadog Error Tracking', color: '#632ca6' },
  { value: 'LOGROCKET', label: 'LogRocket', color: '#764abc' },
]

type SyncOutcome = {
  integrationId: string
  synced: number
  created: number
  updated: number
  scannedProjects: string[]
  createdKeys: string[]
}

export function IntegrationsCard({
  data,
  openTask,
}: {
  data: Workspace
  openTask?: (idOrKey: string) => void
}) {
  const action = useAction()
  const integrations = data.monitoringIntegrations ?? []
  const activeProjects = data.projects.filter(p => !p.archivedAt)

  const [showCreate, setShowCreate] = useState(false)
  const [provider, setProvider] = useState<MonitoringProvider>('SENTRY')
  const [name, setName] = useState('')
  const [projectId, setProjectId] = useState(activeProjects[0]?.id ?? '')
  const [externalBaseUrl, setExternalBaseUrl] = useState('https://sentry.io')
  const [externalOrgSlug, setExternalOrgSlug] = useState('')
  const [externalProjectSlug, setExternalProjectSlug] = useState('')
  const [apiToken, setApiToken] = useState('')
  const [autoCreateBugs, setAutoCreateBugs] = useState(true)
  const [autoResolveSync, setAutoResolveSync] = useState(true)
  const [defaultAssigneeId, setDefaultAssigneeId] = useState('')

  const [lastCreatedKey, setLastCreatedKey] = useState('')
  const [lastSyncOutcome, setLastSyncOutcome] = useState<SyncOutcome | null>(null)
  const [syncingId, setSyncingId] = useState('')
  const [syncLimit, setSyncLimit] = useState('100')
  const [syncTimeWindow, setSyncTimeWindow] = useState<'all' | '24h' | '7d' | '14d' | '30d'>('all')
  const [showWebhookFor, setShowWebhookFor] = useState<Record<string, boolean>>({})
  const [editingId, setEditingId] = useState('')
  const [editBaseUrl, setEditBaseUrl] = useState('')
  const [editOrgSlug, setEditOrgSlug] = useState('')
  const [editProjectSlug, setEditProjectSlug] = useState('')
  const [editToken, setEditToken] = useState('')
  const [discoveredProjects, setDiscoveredProjects] = useState<
    Record<string, { slug: string; name: string; org: string }[]>
  >({})
  const [loadingProjectsId, setLoadingProjectsId] = useState('')

  const baseOrigin = workspaceOrigin(data.workspace)

  async function submitCreate(event: FormEvent) {
    event.preventDefault()
    if (!name.trim() || !projectId) return
    const ok = await action.run(
      () =>
        createMonitoringIntegration({
          provider,
          name: name.trim(),
          projectId,
          externalBaseUrl: externalBaseUrl.trim() || null,
          externalOrgSlug: externalOrgSlug.trim() || null,
          externalProjectSlug: externalProjectSlug.trim() || null,
          apiToken: apiToken.trim() || null,
          autoCreateBugs,
          autoResolveSync,
          defaultAssigneeId: defaultAssigneeId || null,
        }),
      'Monitoring integration created.',
    )
    if (ok) {
      setShowCreate(false)
      setName('')
      setExternalOrgSlug('')
      setExternalProjectSlug('')
      setApiToken('')
    }
  }

  function startEdit(item: MonitoringIntegrationDef) {
    if (editingId === item.id) {
      setEditingId('')
      return
    }
    setEditingId(item.id)
    setEditBaseUrl(item.externalBaseUrl ?? 'https://sentry.io')
    setEditOrgSlug(item.externalOrgSlug ?? '')
    setEditProjectSlug(item.externalProjectSlug ?? '')
    setEditToken('')
  }

  async function submitEdit(event: FormEvent, item: MonitoringIntegrationDef) {
    event.preventDefault()
    const ok = await action.run(
      () =>
        updateMonitoringIntegration(item.id, {
          externalBaseUrl: editBaseUrl.trim() || null,
          externalOrgSlug: editOrgSlug.trim() || null,
          externalProjectSlug: editProjectSlug.trim() || null,
          ...(editToken.trim() ? { apiToken: editToken.trim() } : {}),
        }),
      'Integration settings updated.',
    )
    if (ok) {
      setEditingId('')
      setEditToken('')
    }
  }

  async function handleDiscoverProjects(item: MonitoringIntegrationDef) {
    setLoadingProjectsId(item.id)
    try {
      const res = await listSentryProjects(item.id)
      setDiscoveredProjects(prev => ({ ...prev, [item.id]: res.projects }))
      if (editingId === item.id && res.orgSlug && !editOrgSlug.trim()) {
        setEditOrgSlug(res.orgSlug)
      }
      if (!res.projects.length) {
        action.setFeedback('No Sentry projects returned for this token.', 'error', true)
      }
    } catch (error) {
      action.setFeedback(error instanceof Error ? error.message : 'Unable to load Sentry projects.', 'error', true)
    } finally {
      setLoadingProjectsId('')
    }
  }

  async function toggleProjectSlug(item: MonitoringIntegrationDef, slug: string) {
    const current = (item.externalProjectSlug || '')
      .split(',')
      .map(s => s.trim())
      .filter(Boolean)
    const next = current.includes(slug) ? current.filter(s => s !== slug) : [...current, slug]
    const value = next.join(', ') || null
    await action.run(
      () => updateMonitoringIntegration(item.id, { externalProjectSlug: value }),
      value ? `Selected Sentry projects: ${next.join(', ')}` : 'Reset to sync all Sentry projects in organization.',
    )
    if (editingId === item.id) setEditProjectSlug(next.join(', '))
  }

  async function handleSyncNow(item: MonitoringIntegrationDef) {
    setSyncingId(item.id)
    try {
      const res = await action.run(
        () =>
          syncSentryIntegration(item.id, {
            query: 'is:unresolved',
            timeWindow: syncTimeWindow,
            limit: Number(syncLimit) || 100,
          }),
        'Sentry sync finished.',
      )
      if (res) {
        setLastSyncOutcome({ integrationId: item.id, ...res })
        action.setFeedback(
          `Synced ${res.synced} Sentry issues (${res.created} created, ${res.updated} updated).`,
          'success',
        )
      }
    } finally {
      setSyncingId('')
    }
  }

  return (
    <section className="card panel stack">
      <div className="row" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div className="section-title">
          <Activity size={18} />
          <h2>Error Monitoring &amp; Observability</h2>
        </div>
        <button
          type="button"
          className="primary"
          disabled={!activeProjects.length}
          onClick={() => setShowCreate(v => !v)}
        >
          <Plus size={15} /> {showCreate ? 'Close' : 'Connect integration'}
        </button>
      </div>
      <p className="muted">
        Pull unresolved errors from <strong>Sentry</strong> directly into your project as deduplicated <strong>Bug</strong> issues with stack traces, releases, and frequency counts—and auto-resolve them in Sentry when Bugs close.
      </p>

      <Feedback value={action.feedback} />

      {lastCreatedKey && (
        <div className="row item" style={{ borderColor: 'var(--accent-border)', background: 'var(--accent-soft)' }}>
          <span style={{ fontSize: 12.5 }}>
            Sample alert ingested into <strong>{lastCreatedKey}</strong>.
          </span>
          {openTask && (
            <button type="button" className="secondary" onClick={() => openTask(lastCreatedKey)}>
              Open {lastCreatedKey}
            </button>
          )}
        </div>
      )}

      {lastSyncOutcome && (
        <div
          className="row item"
          style={{
            flexWrap: 'wrap',
            gap: 8,
            borderColor: 'var(--accent-border)',
            background: 'var(--accent-soft)',
          }}
        >
          <span style={{ fontSize: 12.5 }}>
            Synced <strong>{lastSyncOutcome.synced}</strong> issues from{' '}
            <code>{lastSyncOutcome.scannedProjects.join(', ') || 'Sentry'}</code> ({lastSyncOutcome.created} created,{' '}
            {lastSyncOutcome.updated} updated).
          </span>
          {openTask && lastSyncOutcome.createdKeys.length > 0 && (
            <div className="actions" style={{ flexWrap: 'wrap' }}>
              {lastSyncOutcome.createdKeys.slice(0, 5).map(key => (
                <button key={key} type="button" className="secondary" onClick={() => openTask(key)}>
                  Open {key}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {showCreate && (
        <form
          className="stack"
          style={{ padding: 14, borderRadius: 11, border: '1px solid var(--line)', background: '#f8fafc' }}
          onSubmit={submitCreate}
        >
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
            <label>
              Provider
              <SelectField
                ariaLabel="Monitoring provider"
                value={provider}
                options={providerOptions}
                onChange={v => {
                  const next = v as MonitoringProvider
                  setProvider(next)
                  if (next === 'SENTRY') setExternalBaseUrl('https://sentry.io')
                  else if (next === 'DATADOG') setExternalBaseUrl('https://app.datadoghq.com')
                  else setExternalBaseUrl('https://app.logrocket.com')
                }}
              />
            </label>
            <label>
              Integration name
              <input
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="e.g. LamdaFlow Sentry"
                required
                autoFocus
              />
            </label>
            <label>
              Target project (creates Bugs here)
              <SelectField
                ariaLabel="Target project"
                value={projectId}
                options={activeProjects.map(p => ({ value: p.id, label: `${p.key} · ${p.name}`, color: p.color }))}
                onChange={setProjectId}
              />
            </label>
            <label>
              Default assignee (optional)
              <SelectField
                ariaLabel="Default assignee"
                value={defaultAssigneeId}
                clearable
                clearLabel="Unassigned"
                placeholder="Unassigned"
                options={data.users.map(u => ({ value: u.id, label: u.name, sublabel: u.email, avatarName: u.name }))}
                onChange={setDefaultAssigneeId}
              />
            </label>
            <label>
              Provider base URL
              <input
                type="url"
                value={externalBaseUrl}
                onChange={e => setExternalBaseUrl(e.target.value)}
                placeholder="https://your-org.sentry.io"
              />
            </label>
            <label>
              {provider === 'SENTRY' ? 'Sentry Auth Token' : 'API Token (optional)'}
              <input
                type="password"
                value={apiToken}
                onChange={e => setApiToken(e.target.value)}
                placeholder="sntryu_... or sntrys_..."
              />
            </label>
            {provider === 'SENTRY' && (
              <>
                <label>
                  Sentry Organization Slug (optional)
                  <input
                    value={externalOrgSlug}
                    onChange={e => setExternalOrgSlug(e.target.value)}
                    placeholder="Auto-detected from https://org.sentry.io"
                  />
                </label>
                <label>
                  Sentry Project Slug(s) (optional)
                  <input
                    value={externalProjectSlug}
                    onChange={e => setExternalProjectSlug(e.target.value)}
                    placeholder="Blank = sync/pick all org projects"
                  />
                </label>
              </>
            )}
          </div>

          <div className="actions" style={{ flexWrap: 'wrap', gap: 14 }}>
            <label className="check">
              <input type="checkbox" checked={autoCreateBugs} onChange={e => setAutoCreateBugs(e.target.checked)} />
              Create deduplicated BUG issues from alerts
            </label>
            <label className="check">
              <input type="checkbox" checked={autoResolveSync} onChange={e => setAutoResolveSync(e.target.checked)} />
              Auto-resolve Sentry issue when Bug is closed
            </label>
          </div>

          <div className="actions">
            <button type="button" onClick={() => setShowCreate(false)}>Cancel</button>
            <button className="primary" disabled={action.pending || !name.trim() || !projectId}>
              Save integration
            </button>
          </div>
        </form>
      )}

      {integrations.length === 0 ? (
        <div className="item muted">
          No monitoring integrations connected yet. Connect Sentry with your URL and Auth Token to pull unresolved errors directly into your project.
        </div>
      ) : (
        integrations.map(item => {
          const webhookUrl = `${baseOrigin}/api/v1/webhooks/monitoring/${item.id}/${item.webhookSecret}`
          const providerMeta = providerOptions.find(p => p.value === item.provider) ?? providerOptions[0]!
          const isSentry = item.provider === 'SENTRY'
          const selectedSlugs = (item.externalProjectSlug || '')
            .split(',')
            .map(s => s.trim())
            .filter(Boolean)
          const sentryChoices = discoveredProjects[item.id] ?? []
          const webhookVisible = Boolean(showWebhookFor[item.id])
          const isSyncing = syncingId === item.id

          return (
            <div className="item stack" key={item.id} style={{ gap: 10 }}>
              <div className="row" style={{ flexWrap: 'wrap', gap: 10 }}>
                <div className="actions" style={{ flexWrap: 'wrap' }}>
                  <label className="check" style={{ margin: 0 }}>
                    <input
                      type="checkbox"
                      checked={item.enabled}
                      disabled={action.pending}
                      onChange={e =>
                        void action.run(
                          () => updateMonitoringIntegration(item.id, { enabled: e.target.checked }),
                          e.target.checked ? 'Integration enabled.' : 'Integration paused.',
                        )
                      }
                    />
                    <strong>{item.name}</strong>
                  </label>
                  <span className="pill" style={{ borderColor: providerMeta.color + '40', color: providerMeta.color }}>
                    {providerMeta.label}
                  </span>
                  <span className="pill">
                    <span className="pill-dot" style={{ background: item.project.color }} />
                    {item.project.key} · {item.project.name}
                  </span>
                  <span className="pill">{item._count?.alerts ?? 0} linked alerts</span>
                  {item.hasApiToken && <span className="pill">Auth token ready</span>}
                  {item.externalOrgSlug && <span className="pill">Org: {item.externalOrgSlug}</span>}
                  {selectedSlugs.length > 0 && (
                    <span className="pill">Projects: {selectedSlugs.join(', ')}</span>
                  )}
                  {item.lastSyncedAt && (
                    <span className="pill">Last synced {when(item.lastSyncedAt, data.actor.timezone)}</span>
                  )}
                </div>

                <div className="actions" style={{ flexWrap: 'wrap' }}>
                  {isSentry && (
                    <>
                      <div style={{ width: 120 }}>
                        <SelectField
                          ariaLabel="Sentry sync time range"
                          value={syncTimeWindow}
                          options={[
                            { value: 'all', label: 'All time' },
                            { value: '24h', label: 'Last 24 hours' },
                            { value: '7d', label: 'Last 7 days' },
                            { value: '14d', label: 'Last 14 days' },
                            { value: '30d', label: 'Last 30 days' },
                          ]}
                          onChange={v => setSyncTimeWindow(v as 'all' | '24h' | '7d' | '14d' | '30d')}
                        />
                      </div>
                      <div style={{ width: 132 }}>
                        <SelectField
                          ariaLabel="Sync issue limit per Sentry project"
                          value={syncLimit}
                          options={[
                            { value: '25', label: 'Up to 25 / proj' },
                            { value: '100', label: 'Up to 100 / proj' },
                            { value: '250', label: 'Up to 250 / proj' },
                            { value: '500', label: 'Up to 500 / proj' },
                          ]}
                          onChange={setSyncLimit}
                        />
                      </div>
                      <button
                        type="button"
                        className="primary"
                        disabled={action.pending || isSyncing || !item.enabled || !item.hasApiToken}
                        title={
                          item.hasApiToken
                            ? 'Fetch open unresolved issues from Sentry now'
                            : 'Add a Sentry Auth Token first'
                        }
                        onClick={() => void handleSyncNow(item)}
                      >
                        <CloudDownload size={14} />
                        {isSyncing ? 'Syncing Sentry...' : 'Sync Sentry issues'}
                      </button>
                      <button
                        type="button"
                        disabled={action.pending || loadingProjectsId === item.id || !item.hasApiToken}
                        onClick={() => void handleDiscoverProjects(item)}
                      >
                        {loadingProjectsId === item.id ? 'Loading projects...' : 'Pick Sentry projects'}
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    disabled={action.pending || !item.enabled}
                    onClick={async () => {
                      const res = await action.run(
                        () => testMonitoringIntegration(item.id),
                        'Sample alert ingested as Bug.',
                      )
                      if (res?.issueKey) setLastCreatedKey(res.issueKey)
                    }}
                  >
                    <Play size={13} /> Test sample
                  </button>
                  <button
                    type="button"
                    className="icon"
                    title="Edit integration settings"
                    aria-label={`Edit integration ${item.name}`}
                    onClick={() => startEdit(item)}
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    type="button"
                    className="icon"
                    aria-label={`Delete integration ${item.name}`}
                    disabled={action.pending}
                    onClick={() =>
                      void action.run(
                        () => deleteMonitoringIntegration(item.id),
                        'Integration removed.',
                      )
                    }
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>

              {isSentry && sentryChoices.length > 0 && (
                <div
                  className="stack"
                  style={{ gap: 6, padding: '8px 10px', borderRadius: 8, background: '#f8fafc', border: '1px solid var(--line)' }}
                >
                  <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                    <span className="muted" style={{ fontSize: 12 }}>
                      Click Sentry projects to filter sync ({selectedSlugs.length ? `${selectedSlugs.length} selected` : 'all org projects will sync'}):
                    </span>
                    {selectedSlugs.length > 0 && (
                      <button
                        type="button"
                        className="secondary"
                        style={{ fontSize: 11.5, padding: '2px 8px' }}
                        onClick={() =>
                          void action.run(
                            () => updateMonitoringIntegration(item.id, { externalProjectSlug: null }),
                            'Filter cleared: all projects in organization will sync.',
                          )
                        }
                      >
                        Sync all in org
                      </button>
                    )}
                  </div>
                  <div className="actions" style={{ flexWrap: 'wrap', gap: 6 }}>
                    {sentryChoices.map(proj => {
                      const active = selectedSlugs.includes(proj.slug)
                      return (
                        <button
                          key={`${proj.org}-${proj.slug}`}
                          type="button"
                          className={active ? 'primary' : 'secondary'}
                          style={{ fontSize: 12, padding: '4px 10px' }}
                          disabled={action.pending}
                          onClick={() => void toggleProjectSlug(item, proj.slug)}
                        >
                          {proj.org}/{proj.slug}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {editingId === item.id && (
                <form
                  className="stack"
                  style={{ gap: 10, padding: 12, borderRadius: 8, background: '#f8fafc', border: '1px solid var(--line)' }}
                  onSubmit={e => void submitEdit(e, item)}
                >
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
                    <label>
                      Provider base URL
                      <input type="url" value={editBaseUrl} onChange={e => setEditBaseUrl(e.target.value)} />
                    </label>
                    <label>
                      {isSentry ? 'Sentry Organization Slug' : 'Organization Slug'}
                      <input
                        value={editOrgSlug}
                        onChange={e => setEditOrgSlug(e.target.value)}
                        placeholder="e.g. lamda-logs"
                      />
                    </label>
                    <label>
                      {isSentry ? 'Sentry Project Slug(s)' : 'Project Slug(s)'}
                      <input
                        value={editProjectSlug}
                        onChange={e => setEditProjectSlug(e.target.value)}
                        placeholder="Comma-separated or blank for all"
                      />
                    </label>
                    <label>
                      Update Auth Token (leave blank to keep existing)
                      <input
                        type="password"
                        value={editToken}
                        onChange={e => setEditToken(e.target.value)}
                        placeholder={item.hasApiToken ? '•••••••• (configured)' : 'sntryu_...'}
                      />
                    </label>
                  </div>
                  <div className="actions">
                    <button type="button" onClick={() => setEditingId('')}>Cancel</button>
                    <button className="primary" disabled={action.pending}>Save changes</button>
                  </div>
                </form>
              )}

              <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
                <label className="check" style={{ fontSize: 12 }}>
                  <input
                    type="checkbox"
                    checked={item.autoResolveSync}
                    disabled={action.pending}
                    onChange={e =>
                      void action.run(
                        () => updateMonitoringIntegration(item.id, { autoResolveSync: e.target.checked }),
                        e.target.checked ? 'Auto-resolve sync enabled.' : 'Auto-resolve sync disabled.',
                      )
                    }
                  />
                  Auto-resolve in {providerMeta.label} when Bug is closed
                </label>
                <button
                  type="button"
                  className="secondary"
                  style={{ fontSize: 11.5, padding: '3px 8px' }}
                  onClick={() => setShowWebhookFor(prev => ({ ...prev, [item.id]: !prev[item.id] }))}
                >
                  {webhookVisible ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                  Optional webhook URL
                </button>
              </div>

              {webhookVisible && (
                <div className="actions grow" style={{ minWidth: 260, flexWrap: 'nowrap' }}>
                  <input
                    type="text"
                    readOnly
                    value={webhookUrl}
                    aria-label={`Webhook URL for ${item.name}`}
                    style={{
                      minHeight: 30,
                      fontSize: 11.5,
                      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                      background: '#f8fafc',
                    }}
                    onFocus={e => e.target.select()}
                  />
                  <button
                    type="button"
                    className="icon"
                    title="Copy webhook URL"
                    aria-label={`Copy webhook URL for ${item.name}`}
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(webhookUrl)
                        action.setFeedback('Webhook URL copied.', 'success')
                      } catch {
                        action.setFeedback('Unable to copy webhook URL.', 'error', true)
                      }
                    }}
                  >
                    <Copy size={14} />
                  </button>
                  <button
                    type="button"
                    className="icon"
                    title="Rotate webhook secret"
                    aria-label={`Rotate webhook secret for ${item.name}`}
                    disabled={action.pending}
                    onClick={() =>
                      void action.run(
                        () => updateMonitoringIntegration(item.id, { rotateSecret: true }),
                        'Webhook secret rotated.',
                      )
                    }
                  >
                    <RefreshCw size={14} />
                  </button>
                </div>
              )}
            </div>
          )
        })
      )}
    </section>
  )
}
