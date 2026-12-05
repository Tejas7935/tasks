import { BookOpen, ChevronDown, ChevronRight, FolderKanban, ListTodo, Plus, Search, X } from 'lucide-react'
import { useState } from 'react'
import { navigation } from '../../routes/workspace-navigation'
import type { KnowledgeBaseSummary } from '../../types/knowledge'
import { type Project, type Workspace } from '../../types/workspace'

export function WorkspaceSidebar({
  data,
  activeProjects,
  activeProjectId,
  knowledgeBases = [],
  activeKbId,
  mobile,
  page,
  navigate,
  close,
  newProject,
  newKnowledgeBase,
}: {
  data: Workspace
  activeProjects: Project[]
  activeProjectId?: string
  knowledgeBases?: KnowledgeBaseSummary[]
  activeKbId?: string
  mobile: boolean
  page: string
  navigate: (page: string) => void
  close: () => void
  newProject: () => void
  newKnowledgeBase?: () => void
}) {
  const [projectFilter, setProjectFilter] = useState('')
  const [projectsOpen, setProjectsOpen] = useState(true)
  const [kbsOpen, setKbsOpen] = useState(true)

  const term = projectFilter.trim().toLowerCase()
  const filteredProjects = term
    ? activeProjects.filter(project => project.name.toLowerCase().includes(term) || project.key.toLowerCase().includes(term))
    : activeProjects

  function badgeFor(id: string) {
    if (id === 'mine') return data.counts?.myOpen || undefined
    if (id === 'drafts') return data.counts?.drafts || undefined
    if (id === 'archive') return data.counts?.archived || undefined
    return undefined
  }

  return (
    <>
      {mobile && <button className="mobile-scrim" aria-label="Close navigation" onClick={close} />}
      <aside className={'sidebar' + (mobile ? ' mobile-open' : '')}>
        <div className="sidebar-header">
          <button className="brand" onClick={() => navigate('mine')}>
            {data.workspace.logoUrl ? (
              <img
                src={data.workspace.logoUrl}
                alt={data.workspace.name}
                style={{ width: 28, height: 28, borderRadius: 8, objectFit: 'cover', flex: 'none' }}
              />
            ) : (
              <span
                className="brand-icon"
                style={
                  data.workspace.brandColor
                    ? { background: data.workspace.brandColor }
                    : undefined
                }
              >
                <ListTodo size={16} />
              </span>
            )}
            <span>{data.workspace.name}</span>
          </button>
        </div>

        <nav aria-label="Workspace">
          {navigation.slice(0, 8).map(({ id, name, Icon }) => {
            const count = badgeFor(id)
            return (
              <button
                key={id}
                data-tour={'nav-' + id}
                className={'nav-item' + (page === id ? ' selected' : '')}
                aria-current={page === id ? 'page' : undefined}
                onClick={() => navigate(id)}
              >
                <Icon size={15} />
                <span className="nav-label">{name}</span>
                {count !== undefined && <span className="nav-badge">{count}</span>}
              </button>
            )
          })}

          <div className="nav-divider" />

          <div className="nav-heading" data-tour="nav-projects">
            <button
              type="button"
              className="nav-heading-toggle"
              aria-expanded={projectsOpen}
              onClick={() => setProjectsOpen(prev => !prev)}
            >
              {projectsOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
              <span>Projects</span>
            </button>
            {(data.actor.role === 'OWNER' || data.workspacePermissions?.includes('CREATE_PROJECTS')) && (
              <button className="icon" data-tour="btn-new-project" aria-label="New project" title="New project" onClick={newProject}>
                <Plus size={14} />
              </button>
            )}
          </div>

          {projectsOpen && (
            <>
              {activeProjects.length > 4 && (
                <div className="nav-search">
                  <Search size={12} />
                  <input
                    type="text"
                    value={projectFilter}
                    onChange={event => setProjectFilter(event.target.value)}
                    placeholder="Filter projects…"
                    aria-label="Filter projects"
                  />
                  {projectFilter && (
                    <button
                      type="button"
                      className="ghost icon"
                      style={{ width: 18, minWidth: 18, height: 18, minHeight: 18 }}
                      aria-label="Clear project filter"
                      onClick={() => setProjectFilter('')}
                    >
                      <X size={11} />
                    </button>
                  )}
                </div>
              )}

              {!activeProjects.length && <span className="nav-empty">No projects yet</span>}
              {!!activeProjects.length && !filteredProjects.length && <span className="nav-empty">No matching projects</span>}

              {filteredProjects.length > 0 && (
                <div className="nav-lists-scroll">
                  {filteredProjects.map(item => {
                    const selected = activeProjectId === item.id || page === 'project-' + item.id || page === 'list-' + item.id
                    return (
                      <button
                        key={item.id}
                        className={'nav-item' + (selected ? ' selected' : '')}
                        aria-current={selected ? 'page' : undefined}
                        onClick={() => navigate('project-' + item.id)}
                      >
                        <span
                          className="nav-entity-tile"
                          style={{
                            color: item.color,
                            background: `color-mix(in srgb, ${item.color} 13%, white)`,
                            borderColor: `color-mix(in srgb, ${item.color} 26%, white)`,
                          }}
                        >
                          <FolderKanban size={12} color={item.color} />
                        </span>
                        <span className="nav-label">{item.name}</span>
                        <span className="nav-entity-key">{item.key}</span>
                      </button>
                    )
                  })}
                </div>
              )}
            </>
          )}

          <div className="nav-heading" data-tour="nav-kb">
            <button
              type="button"
              className="nav-heading-toggle"
              aria-expanded={kbsOpen}
              onClick={() => setKbsOpen(prev => !prev)}
            >
              {kbsOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
              <span>Knowledge Bases</span>
            </button>
            {newKnowledgeBase && (
              <button className="icon" aria-label="New Knowledge Base" title="New Knowledge Base" onClick={newKnowledgeBase}>
                <Plus size={14} />
              </button>
            )}
          </div>

          {kbsOpen && (
            <>
              {!knowledgeBases.length && <span className="nav-empty">No Knowledge Bases yet</span>}
              {knowledgeBases.length > 0 && (
                <div className="nav-lists-scroll" style={{ maxHeight: 170 }}>
                  {knowledgeBases.map(kb => {
                    const selected = activeKbId === kb.id || page === 'kb-' + kb.id || page === 'kb-key:' + kb.key.toUpperCase()
                    return (
                      <button
                        key={kb.id}
                        className={'nav-item' + (selected ? ' selected' : '')}
                        aria-current={selected ? 'page' : undefined}
                        onClick={() => navigate('kb-key:' + kb.key)}
                      >
                        <span
                          className="nav-entity-tile"
                          style={{
                            color: kb.color,
                            background: `color-mix(in srgb, ${kb.color} 13%, white)`,
                            borderColor: `color-mix(in srgb, ${kb.color} 26%, white)`,
                          }}
                        >
                          <BookOpen size={12} color={kb.color} />
                        </span>
                        <span className="nav-label">{kb.name}</span>
                        <span className="nav-entity-key">{kb.key}</span>
                      </button>
                    )
                  })}
                </div>
              )}
            </>
          )}

          {(() => {
            const canDashboard =
              data.actor.role === 'OWNER' || Boolean(data.workspacePermissions?.includes('VIEW_DASHBOARD'))
            const canManageWorkspace =
              data.actor.role === 'OWNER' || Boolean(data.workspacePermissions?.includes('MANAGE_WORKSPACE'))
            const canManageMembers =
              data.actor.role === 'OWNER' || Boolean(data.workspacePermissions?.includes('MANAGE_MEMBERS_TEAMS'))
            const workspaceNav = navigation.slice(8).filter(item => {
              if (item.id === 'dashboard') return canDashboard
              if (item.id === 'library') return canManageWorkspace
              if (item.id === 'settings') return canManageWorkspace || canManageMembers
              return true
            })
            return (
              <>
                <div className="nav-divider" />
                <div className="nav-heading"><span>Workspace</span></div>
                {workspaceNav.map(({ id, name, Icon }) => (
                  <button
                    key={id}
                    data-tour={'nav-' + id}
                    className={'nav-item' + (page === id ? ' selected' : '')}
                    aria-current={page === id ? 'page' : undefined}
                    onClick={() => navigate(id)}
                  >
                    <Icon size={15} />
                    <span className="nav-label">{name}</span>
                  </button>
                ))}
              </>
            )
          })()}
        </nav>
      </aside>
    </>
  )
}
