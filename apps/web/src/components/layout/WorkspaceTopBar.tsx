import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Bell, ChevronDown, LogOut, Menu, Search, Settings, Sparkles, UserCircle, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useAction } from '../../hooks/useAction'
import { signOut } from '../../services/auth/auth.api'
import { findTasks } from '../../services/tasks/tasks.api'
import { type Workspace } from '../../types/workspace'
import { readableDate } from '../../utils/format'
import { Avatar } from '../common/Avatar'
import { Feedback } from '../common/Feedback'
import { IssueTypeIcon } from '../common/IssueTypeBadge'
import { StatusBadge } from '../common/StatusBadge'

export function WorkspaceTopBar({
  data,
  title,
  projectKey,
  search,
  setSearch,
  unread,
  navigate,
  openNavigation,
  openNotifications,
  startTour,
}: {
  data: Workspace
  title: string
  projectKey?: string
  search: string
  setSearch: (value: string) => void
  unread: number
  navigate: (page: string, task?: string, query?: string) => void
  openNavigation: () => void
  openNotifications: () => void
  startTour?: () => void
}) {
  const [profile, setProfile] = useState(false)
  const [searchFocused, setSearchFocused] = useState(false)
  const [debounced, setDebounced] = useState('')
  const searchWrapRef = useRef<HTMLDivElement>(null)
  const profileRef = useRef<HTMLDivElement>(null)
  const action = useAction()
  const client = useQueryClient()

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(search.trim()), 200)
    return () => clearTimeout(timer)
  }, [search])

  useEffect(() => {
    const onPointer = (event: MouseEvent) => {
      if (!searchWrapRef.current?.contains(event.target as Node)) setSearchFocused(false)
      if (!profileRef.current?.contains(event.target as Node)) setProfile(false)
    }
    document.addEventListener('mousedown', onPointer)
    return () => document.removeEventListener('mousedown', onPointer)
  }, [])

  const quickResults = useQuery({
    queryKey: ['topbar-search', debounced],
    queryFn: () => findTasks(debounced),
    enabled: searchFocused && debounced.length >= 1,
  })

  const showDropdown = searchFocused && search.trim().length > 0

  return (
    <header className="topbar">
      <button className="icon mobile-menu" aria-label="Open navigation" onClick={openNavigation}>
        <Menu size={20} />
      </button>

      <div className="topbar-title-block">
        <span className="topbar-title">{title}</span>
        {projectKey && <span className="topbar-pill">Project · {projectKey}</span>}
      </div>

      <div className="search-wrap" ref={searchWrapRef} data-tour="topbar-search">
        <form
          className="search"
          onSubmit={event => {
            event.preventDefault()
            setSearchFocused(false)
            navigate('search', '', search.trim())
          }}
        >
          <Search size={15} />
          <input
            id="global-search"
            type="search"
            placeholder="Search issues, keys (e.g. GEN-1), comments…"
            aria-label="Search issues, keys, comments, and files"
            value={search}
            onFocus={() => setSearchFocused(true)}
            onChange={event => setSearch(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Escape') {
                setSearchFocused(false)
                event.currentTarget.blur()
              }
            }}
          />
          {search ? (
            <button
              type="button"
              className="ghost icon"
              style={{ width: 20, minWidth: 20, height: 20, minHeight: 20 }}
              aria-label="Clear search"
              onClick={() => setSearch('')}
            >
              <X size={12} />
            </button>
          ) : (
            <kbd>⌘K</kbd>
          )}
        </form>

        {showDropdown && (
          <div className="search-dropdown" role="region" aria-label="Quick search results">
            <div className="search-dropdown-head">
              <span>Matches for “{search.trim()}”</span>
              <span>{quickResults.data?.total ?? '…'} found</span>
            </div>
            <div className="search-dropdown-list">
              {quickResults.isPending && <span className="nav-empty" style={{ padding: 12 }}>Searching…</span>}
              {!quickResults.isPending && quickResults.data?.items.length === 0 && (
                <span className="nav-empty" style={{ padding: 12 }}>No matching issues.</span>
              )}
              {quickResults.data?.items.slice(0, 7).map(task => (
                <button
                  key={task.id}
                  type="button"
                  className="search-result-row"
                  onMouseDown={event => event.preventDefault()}
                  onClick={() => {
                    setSearchFocused(false)
                    navigate('search', task.issueKey, search.trim())
                  }}
                >
                  <IssueTypeIcon type={task.issueType} size={14} />
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="search-result-title">
                      <span className="muted" style={{ marginRight: 6 }}>{task.issueKey}</span>
                      {task.title}
                    </div>
                    {task.dueDate && <small>Due {readableDate(task.dueDate)}</small>}
                  </div>
                  <StatusBadge status={task.status} />
                </button>
              ))}
            </div>
            <div className="search-dropdown-foot">
              <span>Press Enter for full list</span>
              <button
                type="button"
                className="ghost"
                style={{ minHeight: 24, padding: '0 8px', fontSize: 11.5 }}
                onMouseDown={event => event.preventDefault()}
                onClick={() => {
                  setSearchFocused(false)
                  navigate('search', '', search.trim())
                }}
              >
                Open search page
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="header-actions" ref={profileRef}>
        <button
          className="icon notify"
          aria-label={`Notifications (${unread} unread)`}
          onClick={openNotifications}
        >
          <Bell size={18} />
          {unread > 0 && <span className="notify-badge">{unread > 99 ? '99+' : unread}</span>}
        </button>

        <button
          className="profile"
          data-tour="topbar-account"
          aria-label="Account menu"
          aria-expanded={profile}
          onClick={() => setProfile(prev => !prev)}
        >
          <Avatar name={data.actor.name} size={26} />
          <span>{data.actor.name}</span>
          <ChevronDown size={14} />
        </button>

        {profile && (
          <div className="account-menu">
            <div className="account-menu-info">
              <strong style={{ fontSize: 12.5 }}>{data.actor.name}</strong>
              <small>{data.actor.email}</small>
            </div>
            <button
              onClick={() => {
                setProfile(false)
                navigate('profile')
              }}
            >
              <UserCircle size={15} /> My profile &amp; preferences
            </button>
            {(data.actor.role === 'OWNER' ||
              Boolean(data.workspacePermissions?.includes('MANAGE_WORKSPACE')) ||
              Boolean(data.workspacePermissions?.includes('MANAGE_MEMBERS_TEAMS'))) && (
              <button
                onClick={() => {
                  setProfile(false)
                  navigate('settings')
                }}
              >
                <Settings size={15} /> Workspace settings
              </button>
            )}
            {startTour && (
              <button
                onClick={() => {
                  setProfile(false)
                  startTour()
                }}
              >
                <Sparkles size={15} /> Product tour
              </button>
            )}
            <button
              onClick={async () => {
                const signedOut = await action.run(signOut)
                if (signedOut) {
                  setProfile(false)
                  client.clear()
                  navigate('mine')
                }
              }}
            >
              <LogOut size={15} /> Sign out
            </button>
            <Feedback value={action.feedback} />
          </div>
        )}
      </div>
    </header>
  )
}
