import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { AvatarProvider } from './components/common/Avatar'
import { Dialog } from './components/common/Dialog'
import { Feedback } from './components/common/Feedback'
import { KnowledgeBaseDialog } from './components/knowledge/KnowledgeBaseDialog'
import { WorkspaceSidebar } from './components/layout/WorkspaceSidebar'
import { WorkspaceTopBar } from './components/layout/WorkspaceTopBar'
import { NewListDialog } from './components/lists/NewListDialog'
import { ProductTour } from './components/onboarding/ProductTour'
import { buildTourSteps, hasCompletedTour, markTourCompleted } from './components/onboarding/product-tour'
import { NotificationsPanel } from './containers/notifications/NotificationsPanel'
import { MyTasksContainer } from './containers/tasks/MyTasksContainer'
import { TasksContainer } from './containers/tasks/TasksContainer'
import { DashboardPage } from './pages/DashboardPage'
import { IssueDetailPage } from './pages/IssueDetailPage'
import { KnowledgeBasePage } from './pages/KnowledgeBasePage'
import { KnowledgeHomePage } from './pages/KnowledgeHomePage'
import { LibraryPage } from './pages/LibraryPage'
import { ProfilePage } from './pages/ProfilePage'
import { SettingsPage } from './pages/SettingsPage'
import { SignInPage } from './pages/SignInPage'
import { TeamsPage } from './pages/TeamsPage'
import { TimesheetPage } from './pages/TimesheetPage'
import { WorkspaceSetupPage } from './pages/WorkspaceSetupPage'
import { resolveKnowledgeBaseFromRoute, resolveProjectFromRoute, useWorkspaceRoute } from './routes/useWorkspaceRoute'
import { navigation } from './routes/workspace-navigation'
import { getSession } from './services/auth/auth.api'
import { ApiError } from './services/http/client'
import { getNotifications } from './services/planning/planning.api'
import { getWorkspace } from './services/workspace/workspace.api'
import type { TaskDetails } from './types/tasks'

export function App() {
  const account = useQuery({ queryKey: ['auth-session'], queryFn: getSession })
  const session = useQuery({ queryKey: ['workspace'], queryFn: getWorkspace, enabled: !!account.data?.workspaceId })
  const { route, search, setSearch, navigate: updateRoute, replaceTaskUrl, replaceArticleUrl } = useWorkspaceRoute(
    session.data?.projects ?? [],
    session.data?.knowledgeBases ?? [],
    session.data?.workspace.slug,
  )
  const [mobile, setMobile] = useState(false)
  const [newProject, setNewProject] = useState(false)
  const [newKb, setNewKb] = useState(false)
  const [showNotifications, setShowNotifications] = useState(false)
  const [issueBanner, setIssueBanner] = useState<{ key: string; title: string; projectKey: string } | null>(null)
  const [articleBanner, setArticleBanner] = useState<{ key: string; title: string; kbKey: string } | null>(null)
  const [tourOpen, setTourOpen] = useState(false)
  const [tourKey, setTourKey] = useState(0)
  const hasNavigatedRef = useRef(false)
  const notifications = useQuery({ queryKey: ['notifications'], queryFn: getNotifications, enabled: !!session.data, refetchInterval: 30000 })

  useEffect(() => {
    const ws = session.data
    if (!ws) return
    if (!hasCompletedTour(ws.workspace.id, ws.actor.id)) {
      const timer = setTimeout(() => setTourOpen(true), 450)
      return () => clearTimeout(timer)
    }
  }, [session.data?.workspace.id, session.data?.actor.id])

  function navigate(page: string, task = '', query = '', article = '') {
    hasNavigatedRef.current = true
    updateRoute(page, task, query, article)
    setMobile(false)
  }

  useEffect(() => {
    if (!route.task) setIssueBanner(null)
  }, [route.task])

  useEffect(() => {
    if (!route.article) setArticleBanner(null)
  }, [route.article])

  useEffect(() => {
    const wsName = session.data?.workspace.name ?? 'Task Workspace'
    if (route.task && issueBanner && issueBanner.key === route.task) {
      document.title = `${issueBanner.key} · ${issueBanner.title} — ${wsName}`
    } else if (route.article && articleBanner && articleBanner.key === route.article) {
      document.title = `${articleBanner.key} · ${articleBanner.title} — ${wsName}`
    } else if (!route.task && !route.article) {
      document.title = wsName
    }
  }, [route.task, route.article, issueBanner, articleBanner, session.data?.workspace.name])

  useEffect(() => {
    const brand = session.data?.workspace.brandColor
    const root = document.documentElement
    if (brand) {
      root.style.setProperty('--accent', brand)
      root.style.setProperty('--accent-hover', `color-mix(in srgb, ${brand} 86%, #000)`)
      root.style.setProperty('--accent-soft', `color-mix(in srgb, ${brand} 11%, white)`)
      root.style.setProperty('--accent-border', `color-mix(in srgb, ${brand} 30%, white)`)
    } else {
      root.style.removeProperty('--accent')
      root.style.removeProperty('--accent-hover')
      root.style.removeProperty('--accent-soft')
      root.style.removeProperty('--accent-border')
    }
  }, [session.data?.workspace.brandColor])

  if ([account.error, session.error].some(error => error instanceof ApiError && error.status === 401)) return <SignInPage />
  if (account.isPending) return <main className="sign-in"><p>Checking your session…</p></main>
  if (!account.data) return <main className="sign-in"><Feedback value={account.error?.message} /><button onClick={() => void account.refetch()}>Try again</button></main>
  if (!account.data.workspaceId) {
    return <WorkspaceSetupPage name={account.data.name} onComplete={projectId => navigate('project-' + projectId)} />
  }
  if (session.isPending) return <main className="sign-in"><p>Loading workspace…</p></main>
  if (!session.data) return <main className="sign-in"><Feedback value={session.error?.message} /><button onClick={() => void session.refetch()}>Try again</button></main>

  const data = session.data
  const activeProjects = data.projects.filter(project => !project.archivedAt)
  const knowledgeBases = (data.knowledgeBases ?? []).filter(kb => !kb.archivedAt)
  const project = route.task || route.article ? undefined : resolveProjectFromRoute(activeProjects, route.page)
  const activeKb = route.task ? undefined : resolveKnowledgeBaseFromRoute(knowledgeBases, route.page)
  const kbKeyFromRoute = route.page.startsWith('kb-key:')
    ? route.page.slice('kb-key:'.length)
    : route.page.startsWith('kb-')
      ? (activeKb?.key ?? route.page.slice('kb-'.length))
      : ''

  const title = route.task
    ? (issueBanner ? `${issueBanner.key} · ${issueBanner.title}` : route.task)
    : route.article
      ? (articleBanner ? `${articleBanner.key} · ${articleBanner.title}` : route.article)
      : (project?.name ?? activeKb?.name ?? navigation.find(item => item.id === route.page)?.name ?? 'Search Issues')

  const openTask = (idOrKey: string) => navigate(route.page, idOrKey, route.query)
  const openKnowledgeBase = (kbKey: string) => navigate('kb-key:' + kbKey)
  const openArticle = (kbKey: string, articleKey: string) => navigate('kb-key:' + kbKey, '', '', articleKey)

  function handleIssueBack(resolvedTask?: TaskDetails) {
    if (hasNavigatedRef.current && window.history.length > 1) {
      window.history.back()
      return
    }
    if (resolvedTask) {
      navigate('project-' + resolvedTask.projectId)
      return
    }
    navigate('mine')
  }

  return (
    <AvatarProvider users={data.users}>
      <div className="shell">
      <WorkspaceSidebar
        data={data}
        activeProjects={activeProjects}
        activeProjectId={project?.id}
        knowledgeBases={knowledgeBases}
        activeKbId={activeKb?.id}
        mobile={mobile}
        page={route.task ? '' : route.page}
        navigate={page => navigate(page)}
        close={() => setMobile(false)}
        newProject={() => setNewProject(true)}
        newKnowledgeBase={() => setNewKb(true)}
      />
      <div className="body">
        <WorkspaceTopBar
          data={data}
          title={title}
          projectKey={route.task ? issueBanner?.projectKey : project?.key ?? activeKb?.key}
          search={search}
          setSearch={setSearch}
          unread={notifications.data?.unread ?? 0}
          navigate={(page, task, query) => navigate(page, task, query)}
          openNavigation={() => setMobile(true)}
          openNotifications={() => setShowNotifications(true)}
          startTour={() => {
            setTourKey(k => k + 1)
            setTourOpen(true)
          }}
        />
        <main className="main">
          {route.task ? (
            <IssueDetailPage
              key={route.task}
              idOrKey={route.task}
              data={data}
              openTask={openTask}
              openProject={id => navigate('project-' + id)}
              openArticle={openArticle}
              onResolved={task => {
                replaceTaskUrl(task.issueKey)
                setIssueBanner({ key: task.issueKey, title: task.title, projectKey: task.project.key })
              }}
              onBack={handleIssueBack}
            />
          ) : route.page === 'knowledge' ? (
            <KnowledgeHomePage
              data={data}
              openKnowledgeBase={openKnowledgeBase}
              openArticle={openArticle}
              openProject={id => navigate('project-' + id)}
            />
          ) : kbKeyFromRoute ? (
            <KnowledgeBasePage
              key={kbKeyFromRoute + '|' + (route.article ?? '')}
              data={data}
              kbKeyOrId={kbKeyFromRoute}
              articleKeyOrId={route.article || undefined}
              openKnowledgeHome={() => navigate('knowledge')}
              openKnowledgeBase={openKnowledgeBase}
              openArticle={openArticle}
              openProject={id => navigate('project-' + id)}
              openTask={openTask}
              onArticleResolved={(kbKey, articleKey, articleTitle) => {
                replaceArticleUrl(kbKey, articleKey)
                setArticleBanner({ key: articleKey, title: articleTitle, kbKey })
              }}
            />
          ) : route.page === 'teams' ? (
            <TeamsPage
              data={data}
              openProject={id => navigate('project-' + id)}
              openKnowledgeBase={openKnowledgeBase}
            />
          ) : route.page === 'profile' ? (
            <ProfilePage
              data={data}
              openSettings={() => navigate('settings')}
              openProject={id => navigate('project-' + id)}
              startTour={() => {
                setTourKey(k => k + 1)
                setTourOpen(true)
              }}
            />
          ) : route.page === 'settings' ? (
            data.actor.role === 'OWNER' ||
            Boolean(data.workspacePermissions?.includes('MANAGE_WORKSPACE')) ||
            Boolean(data.workspacePermissions?.includes('MANAGE_MEMBERS_TEAMS')) ? (
              <SettingsPage data={data} openProfile={() => navigate('profile')} openTask={openTask} />
            ) : (
              <ProfilePage
                data={data}
                openProject={id => navigate('project-' + id)}
                startTour={() => {
                  setTourKey(k => k + 1)
                  setTourOpen(true)
                }}
              />
            )
          ) : route.page === 'timesheet' ? (
            <TimesheetPage data={data} openTask={openTask} />
          ) : route.page === 'dashboard' &&
            (data.actor.role === 'OWNER' || data.workspacePermissions?.includes('VIEW_DASHBOARD')) ? (
            <DashboardPage data={data} />
          ) : route.page === 'library' &&
            (data.actor.role === 'OWNER' || data.workspacePermissions?.includes('MANAGE_WORKSPACE')) ? (
            <LibraryPage data={data} openTask={openTask} openProject={id => navigate(id ? 'project-' + id : 'archive')} />
          ) : (route.page === 'mine' && !route.query) ||
            (route.page === 'dashboard' && data.actor.role !== 'OWNER' && !data.workspacePermissions?.includes('VIEW_DASHBOARD')) ||
            (route.page === 'library' && data.actor.role !== 'OWNER' && !data.workspacePermissions?.includes('MANAGE_WORKSPACE')) ? (
            <MyTasksContainer
              data={data}
              openTask={openTask}
              openProject={id => navigate('project-' + id)}
              openDrafts={() => navigate('drafts')}
            />
          ) : (
            <TasksContainer
              key={(project?.id ?? route.page) + '|' + route.query}
              data={data}
              page={route.page}
              title={title}
              project={project}
              query={route.query}
              openTask={openTask}
              openProject={id => navigate(id ? 'project-' + id : 'archive')}
              openKnowledgeBase={openKnowledgeBase}
              openDrafts={() => navigate('drafts')}
            />
          )}
        </main>
      </div>
      {newProject && <NewListDialog data={data} close={() => setNewProject(false)} createdProject={id => navigate('project-' + id)} />}
      {newKb && <KnowledgeBaseDialog data={data} close={() => setNewKb(false)} onSaved={kb => openKnowledgeBase(kb.key)} />}
      {showNotifications && (
        <Dialog title="Notifications" close={() => setShowNotifications(false)}>
          <NotificationsPanel
            data={data}
            openTask={id => {
              setShowNotifications(false)
              openTask(id)
            }}
          />
        </Dialog>
      )}
      {tourOpen && (
        <ProductTour
          key={tourKey}
          steps={buildTourSteps(data)}
          onSkip={() => {
            markTourCompleted(data.workspace.id, data.actor.id)
            setTourOpen(false)
          }}
          onComplete={() => {
            markTourCompleted(data.workspace.id, data.actor.id)
            setTourOpen(false)
          }}
        />
      )}
      </div>
    </AvatarProvider>
  )
}
