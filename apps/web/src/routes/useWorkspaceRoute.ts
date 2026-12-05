import { useEffect, useState } from 'react'
import type { KnowledgeBaseSummary } from '../types/knowledge'
import type { Project } from '../types/workspace'
import { stripWorkspacePrefix, withWorkspaceSlug } from '../utils/url'

const PAGE_PATHS: Record<string, string> = {
  mine: '/your-work',
  week: '/week',
  knowledge: '/knowledge',
  teams: '/teams',
  timesheet: '/timesheet',
  completed: '/completed',
  drafts: '/drafts',
  archive: '/archive',
  dashboard: '/dashboard',
  library: '/templates',
  profile: '/profile',
  settings: '/settings',
  search: '/search',
}

const PATH_TO_PAGE: Record<string, string> = {
  '/': 'mine',
  '/your-work': 'mine',
  '/week': 'week',
  '/knowledge': 'knowledge',
  '/teams': 'teams',
  '/timesheet': 'timesheet',
  '/completed': 'completed',
  '/drafts': 'drafts',
  '/archive': 'archive',
  '/dashboard': 'dashboard',
  '/templates': 'library',
  '/profile': 'profile',
  '/settings': 'settings',
  '/search': 'search',
}

function locationState() {
  const params = new URLSearchParams(location.search)
  const { path } = stripWorkspacePrefix(location.pathname)

  if (params.get('task') || params.get('view')) {
    return {
      page: params.get('view') ?? 'mine',
      task: params.get('task') ?? '',
      article: '',
      query: params.get('q') ?? '',
    }
  }

  const browseMatch = path.match(/^\/browse\/([^/]+)/i)
  if (browseMatch?.[1]) {
    return { page: 'mine', task: decodeURIComponent(browseMatch[1]), article: '', query: '' }
  }

  const articleMatch = path.match(/^\/knowledge\/([^/]+)\/articles\/([^/]+)/i)
  if (articleMatch?.[1] && articleMatch?.[2]) {
    return {
      page: 'kb-key:' + decodeURIComponent(articleMatch[1]).toUpperCase(),
      task: '',
      article: decodeURIComponent(articleMatch[2]),
      query: '',
    }
  }

  const kbMatch = path.match(/^\/knowledge\/([^/]+)/i)
  if (kbMatch?.[1]) {
    return {
      page: 'kb-key:' + decodeURIComponent(kbMatch[1]).toUpperCase(),
      task: '',
      article: '',
      query: params.get('q') ?? '',
    }
  }

  const projectMatch = path.match(/^\/projects\/([^/]+)/i)
  if (projectMatch?.[1]) {
    return {
      page: 'project-key:' + decodeURIComponent(projectMatch[1]).toUpperCase(),
      task: '',
      article: '',
      query: params.get('q') ?? '',
    }
  }

  return {
    page: PATH_TO_PAGE[path] ?? 'mine',
    task: '',
    article: '',
    query: params.get('q') ?? '',
  }
}

function buildUrl(
  page: string,
  task: string,
  query: string,
  projects: Project[],
  knowledgeBases: KnowledgeBaseSummary[],
  article = '',
  workspaceSlug?: string | null,
) {
  if (task) {
    return withWorkspaceSlug('/browse/' + encodeURIComponent(task), workspaceSlug)
  }

  if (article) {
    const kbKey = page.startsWith('kb-key:')
      ? page.slice('kb-key:'.length)
      : page.startsWith('kb-')
        ? (knowledgeBases.find(k => k.id === page.slice('kb-'.length))?.key ?? page.slice('kb-'.length))
        : article.split('-')[0] || 'KB'
    return withWorkspaceSlug(
      '/knowledge/' + encodeURIComponent(kbKey) + '/articles/' + encodeURIComponent(article),
      workspaceSlug,
    )
  }

  let base = PAGE_PATHS[page]
  if (!base && (page.startsWith('project-') || page.startsWith('list-'))) {
    const id = page.startsWith('project-') ? page.slice('project-'.length) : page.slice('list-'.length)
    const found = projects.find(p => p.id === id)
    base = '/projects/' + encodeURIComponent(found?.key ?? id)
  } else if (!base && page.startsWith('project-key:')) {
    base = '/projects/' + encodeURIComponent(page.slice('project-key:'.length))
  } else if (!base && page.startsWith('kb-')) {
    const isKey = page.startsWith('kb-key:')
    const keyOrId = isKey ? page.slice('kb-key:'.length) : page.slice('kb-'.length)
    const found = isKey ? undefined : knowledgeBases.find(k => k.id === keyOrId)
    base = '/knowledge/' + encodeURIComponent(found?.key ?? keyOrId)
  }

  const target = withWorkspaceSlug(base ?? '/your-work', workspaceSlug)
  if (query.trim()) {
    const params = new URLSearchParams()
    params.set('q', query.trim())
    return target + '?' + params.toString()
  }
  return target
}

export function resolveProjectFromRoute(projects: Project[], page: string) {
  if (page.startsWith('project-key:')) {
    const keyOrId = page.slice('project-key:'.length)
    return projects.find(p => p.key.toUpperCase() === keyOrId.toUpperCase() || p.id === keyOrId)
  }
  return projects.find(p => page === 'project-' + p.id || page === 'list-' + p.id)
}

export function resolveKnowledgeBaseFromRoute(bases: KnowledgeBaseSummary[], page: string) {
  if (page.startsWith('kb-key:')) {
    const keyOrId = page.slice('kb-key:'.length)
    return bases.find(b => b.key.toUpperCase() === keyOrId.toUpperCase() || b.id === keyOrId)
  }
  if (page.startsWith('kb-')) {
    const id = page.slice('kb-'.length)
    return bases.find(b => b.id === id || b.key.toUpperCase() === id.toUpperCase())
  }
  return undefined
}

export function useWorkspaceRoute(
  projects: Project[] = [],
  knowledgeBases: KnowledgeBaseSummary[] = [],
  workspaceSlug?: string | null,
) {
  const [route, setRoute] = useState(locationState)
  const [search, setSearch] = useState(route.query)

  useEffect(() => {
    const onPop = () => {
      const value = locationState()
      setRoute(value)
      setSearch(value.query)
    }
    addEventListener('popstate', onPop)
    return () => removeEventListener('popstate', onPop)
  }, [])

  // Keep browser address bar aligned with configured /w/<slug>/... prefix
  useEffect(() => {
    if (!workspaceSlug) return
    const { slug: currentSlug } = stripWorkspacePrefix(location.pathname)
    if (currentSlug.toLowerCase() === workspaceSlug.toLowerCase()) return
    if (new URLSearchParams(location.search).has('invite')) return
    const expected = buildUrl(route.page, route.task, route.query, projects, knowledgeBases, route.article, workspaceSlug)
    if (location.pathname + location.search !== expected) {
      history.replaceState({}, '', expected)
    }
  }, [workspaceSlug])

  function navigate(page: string, task = '', query = '', article = '') {
    const targetUrl = buildUrl(page, task, query, projects, knowledgeBases, article, workspaceSlug)
    if (location.pathname + location.search !== targetUrl) {
      history.pushState({}, '', targetUrl)
    }
    setRoute({ page, task, article, query })
    setSearch(query)
  }

  function replaceTaskUrl(issueKeyOrId: string) {
    const targetUrl = withWorkspaceSlug('/browse/' + encodeURIComponent(issueKeyOrId), workspaceSlug)
    if (location.pathname !== targetUrl) {
      history.replaceState({}, '', targetUrl)
    }
    setRoute(prev => (prev.task === issueKeyOrId ? prev : { ...prev, task: issueKeyOrId }))
  }

  function replaceArticleUrl(kbKey: string, articleKey: string) {
    const targetUrl = withWorkspaceSlug(
      '/knowledge/' + encodeURIComponent(kbKey) + '/articles/' + encodeURIComponent(articleKey),
      workspaceSlug,
    )
    if (location.pathname !== targetUrl) {
      history.replaceState({}, '', targetUrl)
    }
    setRoute(prev =>
      prev.article === articleKey && prev.page === 'kb-key:' + kbKey.toUpperCase()
        ? prev
        : { ...prev, page: 'kb-key:' + kbKey.toUpperCase(), article: articleKey },
    )
  }

  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k' && !document.querySelector('[aria-modal="true"]')) {
        event.preventDefault()
        document.getElementById('global-search')?.focus()
      }
    }
    addEventListener('keydown', shortcut)
    return () => removeEventListener('keydown', shortcut)
  }, [])

  return { route, search, setSearch, navigate, replaceTaskUrl, replaceArticleUrl }
}
