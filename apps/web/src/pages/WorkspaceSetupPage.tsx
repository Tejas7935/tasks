import { useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, ArrowRight, Check, Copy, ListTodo, Plus, Rocket, UserPlus, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Feedback } from '../components/common/Feedback'
import { ColorSwatchPicker, LIST_COLORS } from '../components/lists/ColorSwatchPicker'
import { SelectField } from '../components/ui/SelectField'
import { useAction } from '../hooks/useAction'
import { createWorkspace, signOut } from '../services/auth/auth.api'
import { createInvitation } from '../services/workspace/workspace.api'
import { deriveProjectKey } from '../utils/format'
import { deriveWorkspaceSlug } from '../utils/url'

const TIMEZONES = ['UTC', ...Intl.supportedValuesOf('timeZone'), 'Asia/Kolkata'].filter(
  (zone, index, list) => list.indexOf(zone) === index,
)

export function WorkspaceSetupPage({
  name,
  onComplete,
}: {
  name: string
  onComplete?: (projectId: string) => void
}) {
  const action = useAction()
  const client = useQueryClient()
  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [workspaceName, setWorkspaceName] = useState('')
  const [workspaceSlug, setWorkspaceSlug] = useState('')
  const [slugEdited, setSlugEdited] = useState(false)
  const [brandColor, setBrandColor] = useState(LIST_COLORS[0]!)
  const [timezone, setTimezone] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC')
  const [projectName, setProjectName] = useState('General')
  const [projectKey, setProjectKey] = useState('GEN')
  const [keyEdited, setKeyEdited] = useState(false)
  const [projectColor, setProjectColor] = useState(LIST_COLORS[1]!)
  const [inviteEmail, setInviteEmail] = useState('')
  const [queuedEmails, setQueuedEmails] = useState<string[]>([])
  const [createdLinks, setCreatedLinks] = useState<{ email: string; link: string; projectId: string } | null>(null)
  const [linksList, setLinksList] = useState<{ email: string; link: string }[]>([])
  const [createdProjectId, setCreatedProjectId] = useState('')

  const effectiveSlug = (slugEdited ? workspaceSlug : deriveWorkspaceSlug(workspaceName))
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '')
    .slice(0, 48)

  const effectiveKey = (keyEdited ? projectKey : deriveProjectKey(projectName) || 'GEN')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6)

  function queueEmail() {
    const clean = inviteEmail.trim().toLowerCase()
    if (!clean || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return
    if (!queuedEmails.includes(clean)) setQueuedEmails(prev => [...prev, clean])
    setInviteEmail('')
  }

  async function launchWorkspace(event?: FormEvent) {
    event?.preventDefault()
    if (!workspaceName.trim() || !projectName.trim() || effectiveKey.length < 2) return

    const created = await action.run(() =>
      createWorkspace({
        name: workspaceName.trim(),
        slug: effectiveSlug.length >= 2 ? effectiveSlug : undefined,
        brandColor,
        timezone,
        projectName: projectName.trim(),
        projectKey: effectiveKey,
        projectColor,
      }),
    )
    if (!created) return

    setCreatedProjectId(created.projectId)

    if (queuedEmails.length > 0) {
      const links: { email: string; link: string }[] = []
      for (const email of queuedEmails) {
        const res = await action.run(() => createInvitation(email))
        if (res?.path) links.push({ email, link: new URL(res.path, location.origin).href })
      }
      setLinksList(links)
      setCreatedLinks({ email: queuedEmails[0]!, link: links[0]?.link ?? '', projectId: created.projectId })
      return
    }

    await client.invalidateQueries()
    onComplete?.(created.projectId)
  }

  async function finishInvites() {
    await client.invalidateQueries()
    if (createdProjectId) onComplete?.(createdProjectId)
  }

  return (
    <main className="sign-in">
      <div className="sign-card" style={{ minWidth: 'min(520px, calc(100vw - 32px))' }}>
        <div className="row">
          <div className="brand">
            <span className="brand-icon"><ListTodo size={20} /></span>
            <span>Task Workspace</span>
          </div>
          <button
            type="button"
            className="ghost"
            style={{ justifySelf: 'end', minHeight: 30, fontSize: 12 }}
            disabled={action.pending}
            onClick={() => void action.run(signOut)}
          >
            Sign out ({name})
          </button>
        </div>

        <div className="wizard-steps" aria-label="Onboarding progress">
          {[
            { num: 1, label: 'Workspace' },
            { num: 2, label: 'First project' },
            { num: 3, label: 'Invite team' },
          ].map(item => {
            const active = !createdLinks && step === item.num
            const done = Boolean(createdLinks) || step > item.num
            return (
              <div key={item.num} className={'wizard-step' + (active ? ' active' : '') + (done ? ' done' : '')}>
                <span className="wizard-step-num">{done ? <Check size={12} /> : item.num}</span>
                <span>{item.label}</span>
              </div>
            )
          })}
        </div>

        {createdLinks ? (
          <div className="stack" style={{ gap: 14 }}>
            <div className="stack" style={{ gap: 4 }}>
              <h1>Your workspace is ready</h1>
              <p className="muted" style={{ fontSize: 13 }}>
                Share these invitation links with your teammates so they can join right away.
              </p>
            </div>
            <div className="stack" style={{ gap: 8 }}>
              {linksList.map(item => (
                <div className="row item" key={item.email}>
                  <div className="grow" style={{ minWidth: 0 }}>
                    <strong>{item.email}</strong>
                    <small style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.link}</small>
                  </div>
                  <button
                    type="button"
                    className="secondary"
                    style={{ minHeight: 30, fontSize: 12, justifySelf: 'auto' }}
                    onClick={() =>
                      void action.run(async () => {
                        await navigator.clipboard.writeText(item.link)
                        return true
                      }, `Copied invite for ${item.email}.`)
                    }
                  >
                    <Copy size={13} /> Copy
                  </button>
                </div>
              ))}
            </div>
            <Feedback value={action.feedback} />
            <button type="button" className="primary" onClick={() => void finishInvites()}>
              <Rocket size={15} /> Go to {effectiveKey} project board
            </button>
          </div>
        ) : step === 1 ? (
          <form
            className="stack"
            onSubmit={event => {
              event.preventDefault()
              if (workspaceName.trim()) setStep(2)
            }}
          >
            <div className="stack" style={{ gap: 4 }}>
              <h1>Name your workspace</h1>
              <p className="muted" style={{ fontSize: 13 }}>
                Welcome, {name}. Give your team’s workspace a name you’ll recognize.
              </p>
            </div>

            <label>
              Workspace or company name *
              <input
                name="workspace"
                required
                maxLength={200}
                autoFocus
                placeholder="e.g. Acme Product"
                value={workspaceName}
                onChange={e => setWorkspaceName(e.target.value)}
              />
            </label>

            <label>
              Custom site URL slug
              <input
                maxLength={48}
                placeholder="acme-product"
                value={effectiveSlug}
                onChange={e => {
                  setSlugEdited(true)
                  setWorkspaceSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))
                }}
              />
              <small className="muted">
                Your site URL: <strong>{location.origin}/w/{effectiveSlug || 'your-company'}</strong>
              </small>
            </label>

            <ColorSwatchPicker value={brandColor} onChange={setBrandColor} />

            <div className="task-field">
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-2)' }}>Default timezone</span>
              <SelectField
                searchable
                ariaLabel="Timezone"
                searchPlaceholder="Search timezone…"
                options={TIMEZONES.map(zone => ({ value: zone, label: zone }))}
                value={timezone}
                onChange={setTimezone}
              />
            </div>

            <button type="submit" className="primary" disabled={!workspaceName.trim()}>
              Continue <ArrowRight size={15} />
            </button>
          </form>
        ) : step === 2 ? (
          <form
            className="stack"
            onSubmit={event => {
              event.preventDefault()
              if (projectName.trim() && /^[A-Z][A-Z0-9]{1,5}$/.test(effectiveKey)) setStep(3)
            }}
          >
            <div className="stack" style={{ gap: 4 }}>
              <h1>Create your first project</h1>
              <p className="muted" style={{ fontSize: 13 }}>
                Every issue gets an ID using your project key (like <strong>{effectiveKey}-1</strong>).
              </p>
            </div>

            <div className="form-grid">
              <label>
                Project name *
                <input
                  required
                  maxLength={100}
                  autoFocus
                  placeholder="Engineering"
                  value={projectName}
                  onChange={e => setProjectName(e.target.value)}
                />
              </label>
              <label>
                Project key *
                <input
                  required
                  maxLength={6}
                  style={{ textTransform: 'uppercase' }}
                  placeholder="ENG"
                  value={keyEdited ? projectKey : effectiveKey}
                  onChange={e => {
                    setKeyEdited(true)
                    setProjectKey(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                  }}
                />
              </label>
            </div>

            <ColorSwatchPicker value={projectColor} onChange={setProjectColor} />

            <div className="item row" style={{ background: 'var(--surface-3)' }}>
              <div className="actions">
                <span className="nav-code" style={{ background: projectColor }}>{effectiveKey || 'GEN'}</span>
                <div>
                  <strong>{projectName.trim() || 'Project Name'}</strong>
                  <small>Sample issue key: {effectiveKey || 'GEN'}-1</small>
                </div>
              </div>
              <span className="pill">Kanban + Sprints</span>
            </div>

            <div className="actions">
              <button type="button" className="secondary" style={{ flex: 1 }} onClick={() => setStep(1)}>
                <ArrowLeft size={14} /> Back
              </button>
              <button
                type="submit"
                className="primary"
                style={{ flex: 2 }}
                disabled={!projectName.trim() || !/^[A-Z][A-Z0-9]{1,5}$/.test(effectiveKey)}
              >
                Continue <ArrowRight size={15} />
              </button>
            </div>
          </form>
        ) : (
          <form className="stack" onSubmit={launchWorkspace}>
            <div className="stack" style={{ gap: 4 }}>
              <h1>Invite your team</h1>
              <p className="muted" style={{ fontSize: 13 }}>
                Optional — queue teammate emails to generate invite links, or launch right away. Teammates can also self-register from the sign-in screen.
              </p>
            </div>

            <div className="actions" style={{ gap: 6 }}>
              <input
                type="email"
                className="grow"
                placeholder="teammate@company.com"
                value={inviteEmail}
                onChange={e => setInviteEmail(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    queueEmail()
                  }
                }}
              />
              <button type="button" className="secondary" style={{ justifySelf: 'auto' }} onClick={queueEmail}>
                <Plus size={14} /> Add
              </button>
            </div>

            {queuedEmails.length > 0 && (
              <div className="actions" style={{ gap: 6 }}>
                {queuedEmails.map(email => (
                  <span className="pill" key={email}>
                    <UserPlus size={12} />
                    {email}
                    <button
                      type="button"
                      className="icon ghost"
                      style={{ width: 16, minWidth: 16, height: 16, minHeight: 16, padding: 0 }}
                      onClick={() => setQueuedEmails(prev => prev.filter(item => item !== email))}
                    >
                      <X size={11} />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <Feedback value={action.feedback} />

            <div className="actions">
              <button type="button" className="secondary" style={{ flex: 1 }} disabled={action.pending} onClick={() => setStep(2)}>
                <ArrowLeft size={14} /> Back
              </button>
              <button type="submit" className="primary" style={{ flex: 2 }} disabled={action.pending}>
                <Rocket size={15} /> {queuedEmails.length > 0 ? 'Launch & create invites' : 'Launch workspace'}
              </button>
            </div>
          </form>
        )}
      </div>
    </main>
  )
}
