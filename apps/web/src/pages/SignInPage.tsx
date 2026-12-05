import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Eye, EyeOff, FolderKanban, Layers, ListTodo, Mail, Rocket } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Feedback } from '../components/common/Feedback'
import { useAction } from '../hooks/useAction'
import { authenticate, getAuthStatus, getInvitationInfo, getPublicBranding } from '../services/auth/auth.api'

export function SignInPage() {
  const action = useAction()
  const client = useQueryClient()
  const [inviteToken, setInviteToken] = useState(() => new URLSearchParams(location.search).get('invite') ?? '')
  const [mode, setMode] = useState<'login' | 'register'>(() =>
    location.pathname.toLowerCase().startsWith('/signup') ? 'register' : 'login',
  )
  const [modeTouched, setModeTouched] = useState(false)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)

  const statusQuery = useQuery({ queryKey: ['auth-status'], queryFn: getAuthStatus, retry: false })
  const brandingQuery = useQuery({ queryKey: ['auth-branding'], queryFn: getPublicBranding, retry: false })
  const branding = brandingQuery.data
  const inviteQuery = useQuery({
    queryKey: ['auth-invitation', inviteToken],
    queryFn: () => getInvitationInfo(inviteToken),
    enabled: Boolean(inviteToken),
    retry: false,
  })

  const status = statusQuery.data

  useEffect(() => {
    if (!modeTouched && !inviteToken && status && !status.hasWorkspace && !status.hasOwner) {
      setMode('register')
    }
  }, [modeTouched, inviteToken, status])

  function switchMode(next: 'login' | 'register') {
    setModeTouched(true)
    setMode(next)
    action.setFeedback('')
    history.replaceState({}, '', next === 'register' ? '/signup' : '/login')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone
    if (inviteToken) {
      const result = await action.run(() =>
        authenticate('accept', {
          token: inviteToken,
          name: name.trim(),
          password,
          timezone,
        }),
      )
      if (result) {
        history.replaceState({}, '', '/')
        await client.invalidateQueries()
      }
      return
    }

    const endpoint = mode === 'register' ? 'register' : 'login'
    const result = await action.run(() =>
      authenticate(endpoint, {
        ...(mode === 'register' ? { name: name.trim(), timezone } : {}),
        email: email.trim(),
        password,
      }),
    )
    if (result) {
      if (['/login', '/signup'].includes(location.pathname.toLowerCase())) {
        history.replaceState({}, '', '/')
      }
      await client.invalidateQueries()
    }
  }

  const isInvite = Boolean(inviteToken)
  const inviteInvalid = isInvite && inviteQuery.isError
  const passwordValid = password.length >= 10
  const isFirstSiteAdmin = mode === 'register' && status && !status.hasWorkspace && !status.hasOwner

  return (
    <main className="sign-in">
      <div className="auth-shell">
        <section className="auth-brand-pane">
          <div className="brand">
            {branding?.logoUrl ? (
              <img
                src={branding.logoUrl}
                alt={branding.name ?? 'Workspace'}
                style={{ width: 28, height: 28, borderRadius: 7, objectFit: 'cover', flex: 'none' }}
              />
            ) : (
              <span
                className="brand-icon"
                style={branding?.brandColor ? { background: branding.brandColor } : undefined}
              >
                <ListTodo size={20} />
              </span>
            )}
            <span>{branding?.name || 'Task Workspace'}</span>
          </div>
          <div className="stack" style={{ gap: 10 }}>
            <span className="pill" style={{ justifySelf: 'start', background: 'rgba(255,255,255,0.75)' }}>
              {branding?.slug
                ? `${location.origin}/w/${branding.slug}`
                : status?.workspaceName
                  ? `Workspace · ${status.workspaceName}`
                  : 'Modern project workspace'}
            </span>
            <h1 className="auth-hero-title">
              {isInvite
                ? `Join ${inviteQuery.data?.workspaceName ?? 'your team workspace'}`
                : status?.workspaceName
                  ? `Plan, track, and ship together in ${status.workspaceName}`
                  : 'Set up your team’s project tracking hub in minutes'}
            </h1>
            <p className="muted" style={{ fontSize: 13.5, lineHeight: 1.55 }}>
              Organize Epics, Stories, Bugs, and Sprints with clean project URLs, time tracking, and releases.
            </p>
          </div>
          <div className="auth-highlights">
            <div className="auth-highlight-item">
              <Layers size={16} color="var(--purple)" />
              <div>
                <strong>Epics, Stories &amp; Subtasks</strong>
                <small>Structured hierarchy with cross-project linking.</small>
              </div>
            </div>
            <div className="auth-highlight-item">
              <FolderKanban size={16} color="var(--blue)" />
              <div>
                <strong>Boards, Backlog &amp; Sprints</strong>
                <small>Plan active sprints and track progress visually.</small>
              </div>
            </div>
            <div className="auth-highlight-item">
              <Rocket size={16} color="var(--green-700)" />
              <div>
                <strong>Releases &amp; Timesheets</strong>
                <small>Ship versions on schedule and log weekly hours.</small>
              </div>
            </div>
          </div>
        </section>

        <section className="sign-card">
          {isInvite ? (
            <>
              <div className="stack" style={{ gap: 4 }}>
                <h1>Accept invitation</h1>
                <p className="muted" style={{ fontSize: 12.5 }}>
                  {inviteQuery.data
                    ? `Create your account to join ${inviteQuery.data.workspaceName}.`
                    : 'Verify your invitation details below.'}
                </p>
              </div>

              {inviteQuery.isPending && <p className="muted">Checking invitation link…</p>}

              {inviteInvalid ? (
                <div className="stack" style={{ gap: 12 }}>
                  <Feedback value="This invitation link is invalid or has expired. Ask your workspace admin for a fresh invite or create an account below." />
                  <button
                    type="button"
                    className="primary"
                    onClick={() => {
                      history.replaceState({}, '', '/login')
                      setInviteToken('')
                      setMode('login')
                    }}
                  >
                    Go to sign in
                  </button>
                </div>
              ) : inviteQuery.data ? (
                <form className="stack" onSubmit={submit}>
                  <div className="auth-invite-email">
                    <Mail size={14} color="var(--blue)" />
                    <span>{inviteQuery.data.email}</span>
                  </div>
                  <label>
                    Full name
                    <input
                      name="name"
                      required
                      autoFocus
                      maxLength={200}
                      placeholder="Alex Rivera"
                      autoComplete="name"
                      value={name}
                      onChange={e => setName(e.target.value)}
                    />
                  </label>
                  <label>
                    Password
                    <div className="password-input-wrap">
                      <input
                        name="password"
                        type={showPassword ? 'text' : 'password'}
                        minLength={10}
                        required
                        placeholder="At least 10 characters"
                        autoComplete="new-password"
                        value={password}
                        onChange={e => setPassword(e.target.value)}
                      />
                      <button
                        type="button"
                        className="icon ghost password-toggle"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        onClick={() => setShowPassword(prev => !prev)}
                      >
                        {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                  </label>
                  <small className="auth-pw-hint" style={passwordValid ? { color: 'var(--green-700)' } : undefined}>
                    <Check size={12} /> Minimum 10 characters
                  </small>
                  <Feedback value={action.feedback} />
                  <button className="primary" disabled={action.pending}>Join workspace</button>
                </form>
              ) : null}
            </>
          ) : (
            <>
              <div className="auth-tabs" role="tablist" aria-label="Account access">
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'login'}
                  className={mode === 'login' ? 'active' : ''}
                  onClick={() => switchMode('login')}
                >
                  Sign in
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'register'}
                  className={mode === 'register' ? 'active' : ''}
                  onClick={() => switchMode('register')}
                >
                  Create account
                </button>
              </div>

              <div className="stack" style={{ gap: 4 }}>
                <h1>{mode === 'login' ? 'Sign in to continue' : 'Create your account'}</h1>
                <p className="muted" style={{ fontSize: 12.5 }}>
                  {mode === 'login'
                    ? (status?.workspaceName ? `Sign in with your ${status.workspaceName} credentials.` : 'Enter your email and password.')
                    : isFirstSiteAdmin
                      ? 'You’ll configure your workspace name, first project, and team invites next.'
                      : status?.workspaceName
                        ? `Create an account to join ${status.workspaceName}.`
                        : 'Create your account to get started.'}
                </p>
              </div>

              <form className="stack" onSubmit={submit}>
                {mode === 'register' && (
                  <label>
                    Full name
                    <input
                      name="name"
                      required
                      autoFocus
                      maxLength={200}
                      placeholder="Alex Rivera"
                      autoComplete="name"
                      value={name}
                      onChange={e => setName(e.target.value)}
                    />
                  </label>
                )}

                <label>
                  Work email
                  <input
                    name="email"
                    type="email"
                    required
                    autoFocus={mode === 'login'}
                    spellCheck={false}
                    placeholder="alex@company.com"
                    autoComplete={mode === 'login' ? 'username' : 'email'}
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                  />
                </label>

                <label>
                  Password
                  <div className="password-input-wrap">
                    <input
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      minLength={10}
                      required
                      placeholder={mode === 'register' ? 'At least 10 characters' : 'Enter your password'}
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      value={password}
                      onChange={e => setPassword(e.target.value)}
                    />
                    <button
                      type="button"
                      className="icon ghost password-toggle"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      onClick={() => setShowPassword(prev => !prev)}
                    >
                      {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </label>

                {mode === 'register' && (
                  <small className="auth-pw-hint" style={passwordValid ? { color: 'var(--green-700)' } : undefined}>
                    <Check size={12} /> Minimum 10 characters
                  </small>
                )}

                <Feedback value={action.feedback} />

                <button type="submit" className="primary" disabled={action.pending}>
                  {mode === 'login' ? 'Sign in' : isFirstSiteAdmin ? 'Continue to setup' : 'Create account'}
                </button>
              </form>

              <div className="auth-switch-foot">
                {mode === 'login' ? (
                  <span>
                    New to the team?{' '}
                    <button type="button" className="auth-link-btn" onClick={() => switchMode('register')}>
                      Create an account
                    </button>
                  </span>
                ) : (
                  <span>
                    Already have an account?{' '}
                    <button type="button" className="auth-link-btn" onClick={() => switchMode('login')}>
                      Sign in
                    </button>
                  </span>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </main>
  )
}
