import { useQuery } from '@tanstack/react-query'
import { BookOpen, FileText, FolderKanban, Link2, MessageSquare, Paperclip, Plus, Search, Users, X } from 'lucide-react'
import { useState } from 'react'
import { Avatar } from '../components/common/Avatar'
import { Empty, Feedback } from '../components/common/Feedback'
import { CreateArticleDialog } from '../components/knowledge/CreateArticleDialog'
import { KnowledgeBaseDialog } from '../components/knowledge/KnowledgeBaseDialog'
import { getKnowledgeBases, queryArticles } from '../services/knowledge/knowledge.api'
import type { KnowledgeBaseSummary } from '../types/knowledge'
import type { Workspace } from '../types/workspace'
import { when } from '../utils/format'

export function KnowledgeHomePage({
  data,
  openKnowledgeBase,
  openArticle,
  openProject,
}: {
  data: Workspace
  openKnowledgeBase: (kbKey: string) => void
  openArticle: (kbKey: string, articleKey: string) => void
  openProject: (projectId: string) => void
}) {
  const [search, setSearch] = useState('')
  const [filterMode, setFilterMode] = useState<'all' | 'published' | 'drafts'>('all')
  const [showNewKb, setShowNewKb] = useState(false)
  const [showNewArticle, setShowNewArticle] = useState(false)

  const basesQuery = useQuery({ queryKey: ['knowledge-bases'], queryFn: getKnowledgeBases })
  const articlesQuery = useQuery({
    queryKey: ['knowledge-articles', search, filterMode],
    queryFn: () => queryArticles({ q: search.trim() || undefined, draft: filterMode, limit: 40 }),
  })

  const bases: KnowledgeBaseSummary[] = basesQuery.data ?? data.knowledgeBases ?? []
  const articles = articlesQuery.data?.items ?? []

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="page-heading">
        <div>
          <div className="actions">
            <BookOpen size={20} color="var(--purple)" />
            <h1>Knowledge</h1>
          </div>
          <p>Team Knowledge Bases, product specs, runbooks, and docs connected to your Projects.</p>
        </div>
        <div className="actions">
          <button type="button" onClick={() => setShowNewKb(true)}>
            <Plus size={15} /> New Knowledge Base
          </button>
          <button
            type="button"
            className="primary"
            disabled={!bases.length}
            onClick={() => setShowNewArticle(true)}
          >
            <Plus size={15} strokeWidth={2.5} /> New Article
          </button>
        </div>
      </div>

      <Feedback value={basesQuery.error?.message || articlesQuery.error?.message} />

      <section className="stack" style={{ gap: 10 }}>
        <div className="row">
          <h2>Knowledge Bases ({bases.length})</h2>
        </div>

        {!bases.length && !basesQuery.isPending ? (
          <Empty>
            <BookOpen size={28} />
            <h2>No Knowledge Bases yet</h2>
            <p>Create your first Knowledge Base (like Engineering Handbook or Product Specs) to start writing Articles.</p>
            <button type="button" className="primary" onClick={() => setShowNewKb(true)}>
              Create Knowledge Base
            </button>
          </Empty>
        ) : (
          <div className="kb-grid">
            {bases.map(kb => (
              <article className="kb-card card panel" key={kb.id}>
                <div className="row" style={{ alignItems: 'flex-start' }}>
                  <button
                    type="button"
                    className="kb-card-title-btn"
                    onClick={() => openKnowledgeBase(kb.key)}
                  >
                    <span className="nav-code" style={{ background: kb.color }}>{kb.key}</span>
                    <strong>{kb.name}</strong>
                  </button>
                  <span className="pill">
                    {kb._count?.articles ?? 0} {(kb._count?.articles ?? 0) === 1 ? 'article' : 'articles'}
                  </span>
                </div>
                {kb.description && <p className="muted" style={{ fontSize: 12.5 }}>{kb.description}</p>}
                {(kb.projects.length > 0 || (kb.teams?.length ?? 0) > 0) && (
                  <div className="actions" style={{ gap: 6 }}>
                    {kb.projects.map(({ project }) => (
                      <button
                        key={project.id}
                        type="button"
                        className="pill"
                        onClick={() => openProject(project.id)}
                        title={`Open project ${project.name}`}
                      >
                        <FolderKanban size={11} color={project.color} />
                        {project.key}
                      </button>
                    ))}
                    {kb.teams?.map(({ team }) => (
                      <span
                        key={team.id}
                        className="pill"
                        title={`Team: ${team.name}`}
                      >
                        <Users size={11} color={team.color} />
                        {team.key}
                      </span>
                    ))}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="stack" style={{ gap: 10 }}>
        <div className="toolbar">
          <div className="actions">
            <h2>Articles</h2>
            <div className="chip-bar">
              {([
                ['all', 'All'],
                ['published', 'Published'],
                ['drafts', 'Drafts'],
              ] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={'filter-chip' + (filterMode === id ? ' active' : '')}
                  onClick={() => setFilterMode(id)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="search" style={{ width: 250, height: 32, background: 'var(--white)' }}>
            <Search size={13} />
            <input
              type="text"
              placeholder="Search articles, keys, tags…"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
            {search && (
              <button
                type="button"
                className="ghost icon"
                style={{ width: 18, minWidth: 18, height: 18, minHeight: 18 }}
                onClick={() => setSearch('')}
              >
                <X size={11} />
              </button>
            )}
          </div>
        </div>

        {articlesQuery.isPending ? (
          <Empty>Loading articles…</Empty>
        ) : !articles.length ? (
          <Empty>
            <FileText size={24} />
            <h2>{search ? 'No matching articles' : 'No articles yet'}</h2>
            <p>{search ? 'Try another keyword or clear your search filter.' : 'Create an article inside any Knowledge Base.'}</p>
          </Empty>
        ) : (
          <div className="card kb-article-list">
            {articles.map(article => (
              <div className="kb-article-row" key={article.id}>
                <div className="grow stack" style={{ gap: 4, minWidth: 0 }}>
                  <div className="actions" style={{ gap: 8 }}>
                    <span className="issue-key-chip">{article.articleKey}</span>
                    <button
                      type="button"
                      className="task-name"
                      onClick={() => openArticle(article.knowledgeBase?.key ?? article.articleKey.split('-')[0]!, article.articleKey)}
                    >
                      {article.title}
                    </button>
                    {article.draft && <span className="pill">Draft</span>}
                  </div>
                  <div className="task-meta">
                    {article.knowledgeBase && (
                      <button
                        type="button"
                        className="pill"
                        onClick={() => openKnowledgeBase(article.knowledgeBase!.key)}
                      >
                        <span className="pill-dot" style={{ background: article.knowledgeBase.color }} />
                        {article.knowledgeBase.name}
                      </button>
                    )}
                    <span>Updated {when(article.updatedAt, data.actor.timezone)}</span>
                    {article.tags.slice(0, 3).map(tag => (
                      <span className="pill" key={tag}>#{tag}</span>
                    ))}
                  </div>
                </div>
                <div className="actions nowrap" style={{ gap: 10, color: 'var(--ink-3)', fontSize: 12 }}>
                  {!!article._count.linkedTasks && (
                    <span className="actions" style={{ gap: 4 }} title="Linked issues">
                      <Link2 size={13} /> {article._count.linkedTasks}
                    </span>
                  )}
                  {!!article._count.comments && (
                    <span className="actions" style={{ gap: 4 }}>
                      <MessageSquare size={13} /> {article._count.comments}
                    </span>
                  )}
                  {!!article._count.files && (
                    <span className="actions" style={{ gap: 4 }}>
                      <Paperclip size={13} /> {article._count.files}
                    </span>
                  )}
                  <Avatar name={article.lastEditor.name} size={22} />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {showNewKb && (
        <KnowledgeBaseDialog
          data={data}
          close={() => setShowNewKb(false)}
          onSaved={kb => openKnowledgeBase(kb.key)}
        />
      )}

      {showNewArticle && (
        <CreateArticleDialog
          knowledgeBases={bases}
          close={() => setShowNewArticle(false)}
          onCreated={(kbKey, articleKey) => openArticle(kbKey, articleKey)}
        />
      )}
    </div>
  )
}
