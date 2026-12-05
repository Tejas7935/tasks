import { useQuery } from '@tanstack/react-query'
import {
  Archive,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Clipboard,
  Download,
  Eye,
  FileText,
  FolderKanban,
  History,
  Link2,
  Pencil,
  Plus,
  RotateCcw,
  Send,
  Settings2,
  Trash2,
  Unlink,
} from 'lucide-react'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Avatar } from '../components/common/Avatar'
import { ConfirmDialog } from '../components/common/ConfirmDialog'
import { Dialog } from '../components/common/Dialog'
import { Empty, Feedback } from '../components/common/Feedback'
import { IssueTypeIcon } from '../components/common/IssueTypeBadge'
import { Editor, extractMentionIds, Markdown } from '../components/common/RichText'
import { StatusBadge } from '../components/common/StatusBadge'
import { CreateArticleDialog } from '../components/knowledge/CreateArticleDialog'
import { KnowledgeBaseDialog } from '../components/knowledge/KnowledgeBaseDialog'
import { SelectField } from '../components/ui/SelectField'
import { useAction } from '../hooks/useAction'
import {
  addArticleComment,
  archiveArticle,
  articleFileUrl,
  deleteArticleComment,
  deleteArticleDraft,
  getArticle,
  getKnowledgeBaseTree,
  linkArticleTask,
  removeArticleFile,
  restoreArticleRevision,
  updateArticle,
  uploadArticleFile,
} from '../services/knowledge/knowledge.api'
import { findTasks } from '../services/tasks/tasks.api'
import { ARTICLE_TEMPLATES, type ArticleRevision, type ArticleSummary } from '../types/knowledge'
import type { Workspace } from '../types/workspace'
import { when } from '../utils/format'
import { workspaceShareUrl } from '../utils/url'

const imageTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']

function buildChildrenMap(articles: ArticleSummary[]) {
  const map = new Map<string | null, ArticleSummary[]>()
  for (const item of articles) {
    const key = item.parentId ?? null
    const bucket = map.get(key)
    if (bucket) bucket.push(item)
    else map.set(key, [item])
  }
  return map
}

export function KnowledgeBasePage({
  data,
  kbKeyOrId,
  articleKeyOrId,
  openKnowledgeHome,
  openKnowledgeBase,
  openArticle,
  openProject,
  openTask,
  onArticleResolved,
}: {
  data: Workspace
  kbKeyOrId: string
  articleKeyOrId?: string
  openKnowledgeHome: () => void
  openKnowledgeBase: (kbKey: string) => void
  openArticle: (kbKey: string, articleKey: string) => void
  openProject: (projectId: string) => void
  openTask: (issueKey: string) => void
  onArticleResolved?: (kbKey: string, articleKey: string, title: string) => void
}) {
  const action = useAction()
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [editing, setEditing] = useState(false)
  const [editTitle, setEditTitle] = useState('')
  const [editBody, setEditBody] = useState('')
  const [editTags, setEditTags] = useState('')
  const [editParentId, setEditParentId] = useState('')
  const [commentBody, setCommentBody] = useState('')
  const [linkIssueId, setLinkIssueId] = useState('')
  const [tab, setTab] = useState<'Comments' | 'History' | 'Attachments'>('Comments')
  const [previewRev, setPreviewRev] = useState<ArticleRevision | null>(null)
  const [previewImage, setPreviewImage] = useState<{ id: string; name: string } | null>(null)
  const [showKbSettings, setShowKbSettings] = useState(false)
  const [createOpts, setCreateOpts] = useState<{ parentId?: string; templateId?: 'blank' | 'meeting' | 'prd' | 'decision' | 'runbook' } | null>(null)
  const [confirmMode, setConfirmMode] = useState<'archive' | 'discard' | null>(null)

  const treeQuery = useQuery({
    queryKey: ['knowledge-base-tree', kbKeyOrId],
    queryFn: () => getKnowledgeBaseTree(kbKeyOrId),
  })

  const articleQuery = useQuery({
    queryKey: ['knowledge-article', articleKeyOrId],
    queryFn: () => getArticle(articleKeyOrId!),
    enabled: Boolean(articleKeyOrId),
  })

  const issueSearchQuery = useQuery({
    queryKey: ['article-linkable-issues'],
    queryFn: () => findTasks(''),
    enabled: Boolean(articleKeyOrId),
  })

  const base = treeQuery.data?.base
  const treeArticles = treeQuery.data?.articles ?? []
  const article = articleQuery.data
  const childrenMap = useMemo(() => buildChildrenMap(treeArticles), [treeArticles])
  const bases = data.knowledgeBases ?? (base ? [base] : [])

  useEffect(() => {
    setEditing(false)
  }, [articleKeyOrId])

  useEffect(() => {
    if (!article) return
    onArticleResolved?.(article.knowledgeBase.key, article.articleKey, article.title)
  }, [article?.id, article?.articleKey, article?.title])

  function startEditing() {
    if (!article) return
    setEditTitle(article.title)
    setEditBody(article.body)
    setEditTags(article.tags.join(', '))
    setEditParentId(article.parentId ?? '')
    setEditing(true)
  }

  async function saveEdits(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!article || !editTitle.trim()) return
    const nextTags = editTags.split(',').map(t => t.trim()).filter(Boolean)
    const saved = await action.run(
      () =>
        updateArticle(article.id, {
          version: article.version,
          title: editTitle.trim(),
          body: editBody,
          tags: nextTags,
          parentId: editParentId || null,
        }),
      'Article saved.',
    )
    if (saved) setEditing(false)
  }

  async function submitComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!article || !commentBody.trim()) return
    const mentions = extractMentionIds(commentBody, data.users, data.actor.id)
    const ok = await action.run(
      () => addArticleComment(article.id, commentBody.trim(), mentions),
      'Comment posted.',
    )
    if (ok) setCommentBody('')
  }

  function renderTreeBranch(parentId: string | null, depth = 0) {
    const nodes = childrenMap.get(parentId) ?? []
    if (!nodes.length) return null
    return nodes.map(node => {
      const subNodes = childrenMap.get(node.id) ?? []
      const hasChildren = subNodes.length > 0
      const isExpanded = expanded[node.id] ?? true
      const isActive = article?.id === node.id || articleKeyOrId?.toUpperCase() === node.articleKey
      return (
        <div key={node.id} className="kb-tree-group">
          <div
            className={'kb-tree-node' + (isActive ? ' active' : '')}
            style={{ paddingLeft: 8 + depth * 14 }}
          >
            {hasChildren ? (
              <button
                type="button"
                className="kb-tree-chevron"
                aria-label={isExpanded ? 'Collapse' : 'Expand'}
                onClick={() => setExpanded(prev => ({ ...prev, [node.id]: !isExpanded }))}
              >
                {isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              </button>
            ) : (
              <span className="kb-tree-spacer" />
            )}
            <button
              type="button"
              className="kb-tree-link"
              onClick={() => openArticle(base?.key ?? kbKeyOrId, node.articleKey)}
            >
              <FileText size={13} />
              <span className="kb-tree-label">{node.title}</span>
              {node.draft && <span className="pill" style={{ fontSize: 10, padding: '0 6px', minHeight: 16 }}>Draft</span>}
            </button>
            <button
              type="button"
              className="icon ghost kb-tree-add"
              title={`Add child article under ${node.title}`}
              aria-label={`Add child article under ${node.title}`}
              onClick={() => setCreateOpts({ parentId: node.id })}
            >
              <Plus size={12} />
            </button>
          </div>
          {hasChildren && isExpanded && renderTreeBranch(node.id, depth + 1)}
        </div>
      )
    })
  }

  if (treeQuery.isPending) return <Empty>Loading Knowledge Base…</Empty>
  if (treeQuery.error || !base) return <Feedback value={treeQuery.error?.message ?? 'Knowledge Base not found.'} />

  const linkedTaskIds = new Set(article?.linkedTasks.map(l => l.task.id) ?? [])
  const linkableIssues = (issueSearchQuery.data?.items ?? [])
    .filter(item => !linkedTaskIds.has(item.id))
    .map(item => ({
      value: item.id,
      label: `${item.issueKey} · ${item.title}`,
      sublabel: item.status.name,
      color: item.status.color,
    }))

  const parentOptions = treeArticles
    .filter(item => item.id !== article?.id)
    .map(item => ({ value: item.id, label: `${item.articleKey} · ${item.title}` }))

  const shareUrl = workspaceShareUrl(
    data.workspace,
    article
      ? `/knowledge/${encodeURIComponent(base.key)}/articles/${encodeURIComponent(article.articleKey)}`
      : `/knowledge/${encodeURIComponent(base.key)}`,
  )

  return (
    <div className="kb-shell">
      <aside className="kb-tree-rail card">
        <div className="kb-tree-head">
          <button type="button" className="kb-card-title-btn" onClick={() => openKnowledgeBase(base.key)}>
            <span className="nav-code" style={{ background: base.color }}>{base.key}</span>
            <strong>{base.name}</strong>
          </button>
          <div className="actions" style={{ gap: 4 }}>
            <button
              type="button"
              className="icon ghost"
              title="Knowledge Base settings"
              aria-label="Knowledge Base settings"
              onClick={() => setShowKbSettings(true)}
            >
              <Settings2 size={15} />
            </button>
            <button
              type="button"
              className="icon secondary"
              title="New article"
              aria-label="New article"
              onClick={() => setCreateOpts({})}
            >
              <Plus size={15} />
            </button>
          </div>
        </div>

        {base.projects.length > 0 && (
          <div className="kb-tree-projects">
            {base.projects.map(({ project }) => (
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
          </div>
        )}

        <div className="kb-tree-scroll" aria-label="Articles hierarchy">
          {!treeArticles.length ? (
            <p className="muted" style={{ padding: '12px 10px', fontSize: 12 }}>No articles yet.</p>
          ) : (
            renderTreeBranch(null, 0)
          )}
        </div>
      </aside>

      <div className="kb-main stack">
        <div className="issue-page-topbar">
          <nav className="drawer-breadcrumb" aria-label="Knowledge breadcrumb">
            <button type="button" className="drawer-crumb-btn" onClick={openKnowledgeHome}>
              <BookOpen size={13} />
              <span>Knowledge</span>
            </button>
            <ChevronRight size={13} color="var(--ink-3)" />
            <button type="button" className="drawer-crumb-btn" onClick={() => openKnowledgeBase(base.key)}>
              <span className="nav-code" style={{ background: base.color, height: 18, minWidth: 24, fontSize: 9 }}>
                {base.key}
              </span>
              <span>{base.name}</span>
            </button>
            {article?.parent && (
              <>
                <ChevronRight size={13} color="var(--ink-3)" />
                <button
                  type="button"
                  className="drawer-crumb-btn"
                  onClick={() => openArticle(base.key, article.parent!.articleKey)}
                >
                  <span>{article.parent.title}</span>
                </button>
              </>
            )}
            {article && (
              <>
                <ChevronRight size={13} color="var(--ink-3)" />
                <span className="drawer-crumb-current">{article.articleKey}</span>
              </>
            )}
          </nav>

          <div className="actions nowrap">
            <button
              type="button"
              className="secondary"
              onClick={() =>
                void action.run(async () => {
                  await navigator.clipboard.writeText(shareUrl)
                  return true
                }, 'Link copied.')
              }
            >
              <Clipboard size={14} /> Copy link
            </button>
            {!article && (
              <button type="button" className="primary" onClick={() => setCreateOpts({})}>
                <Plus size={15} strokeWidth={2.5} /> New article
              </button>
            )}
          </div>
        </div>

        <Feedback value={action.feedback || articleQuery.error?.message} />

        {!articleKeyOrId ? (
          <div className="stack">
            <section className="card panel stack" style={{ gap: 12 }}>
              <div className="row">
                <div className="actions">
                  <span className="nav-code" style={{ background: base.color }}>{base.key}</span>
                  <h1>{base.name}</h1>
                </div>
                <button type="button" className="secondary" onClick={() => setShowKbSettings(true)}>
                  <Settings2 size={14} /> Edit details
                </button>
              </div>
              <p className="muted">{base.description || 'Shared Knowledge Base for team articles, specs, and notes.'}</p>
            </section>

            <section className="card panel stack" style={{ gap: 12 }}>
              <h2>Start from a template</h2>
              <div className="kb-template-grid">
                {ARTICLE_TEMPLATES.map(tpl => (
                  <button
                    key={tpl.id}
                    type="button"
                    className="kb-template-btn"
                    onClick={() => setCreateOpts({ templateId: tpl.id })}
                  >
                    <div className="actions" style={{ gap: 6 }}>
                      <FileText size={13} color="var(--purple)" />
                      <strong>{tpl.name}</strong>
                    </div>
                    <small>{tpl.description}</small>
                  </button>
                ))}
              </div>
            </section>
          </div>
        ) : articleQuery.isPending ? (
          <div className="card panel"><p className="muted">Loading article {articleKeyOrId}…</p></div>
        ) : article ? (
          <>
            <article className="card panel stack" style={{ gap: 14 }}>
              <div className="row">
                <div className="actions">
                  <span className="issue-key-chip">{article.articleKey}</span>
                  {article.draft ? <span className="pill">Draft</span> : <span className="pill" style={{ background: 'var(--green-50)', color: 'var(--green-700)' }}>Published</span>}
                  <span className="pill">v{article.version}</span>
                </div>
                <div className="actions">
                  {!editing && !article.archivedAt && article.draft && (
                    <button
                      type="button"
                      className="primary"
                      disabled={action.pending}
                      onClick={() =>
                        void action.run(
                          () => updateArticle(article.id, { version: article.version, draft: false }),
                          'Article published.',
                        )
                      }
                    >
                      <Send size={13} /> Publish
                    </button>
                  )}
                  {!editing && !article.archivedAt && (
                    <button type="button" className="secondary" onClick={startEditing}>
                      <Pencil size={13} /> Edit
                    </button>
                  )}
                  {!editing && !article.archivedAt && (
                    <button type="button" onClick={() => setCreateOpts({ parentId: article.id })}>
                      <Plus size={13} /> Child article
                    </button>
                  )}
                  {article.draft && !article.archivedAt && (
                    <button type="button" className="danger" onClick={() => setConfirmMode('discard')}>
                      <Trash2 size={13} /> Discard
                    </button>
                  )}
                  <button
                    type="button"
                    className={article.archivedAt ? 'secondary' : ''}
                    onClick={() => {
                      if (article.archivedAt) void action.run(() => archiveArticle(article.id, false), 'Article restored.')
                      else setConfirmMode('archive')
                    }}
                  >
                    {article.archivedAt ? <RotateCcw size={13} /> : <Archive size={13} />}
                    {article.archivedAt ? 'Restore' : 'Archive'}
                  </button>
                </div>
              </div>

              {editing ? (
                <form className="stack" onSubmit={saveEdits}>
                  <label>
                    Title
                    <input required maxLength={200} value={editTitle} onChange={e => setEditTitle(e.target.value)} />
                  </label>
                  <div className="form-grid">
                    <div className="task-field">
                      <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-2)' }}>Parent article</span>
                      <SelectField
                        ariaLabel="Parent article"
                        searchable
                        clearable
                        clearLabel="Top-level article"
                        placeholder="Top-level article"
                        options={parentOptions}
                        value={editParentId}
                        onChange={setEditParentId}
                      />
                    </div>
                    <label>
                      Tags (comma separated)
                      <input value={editTags} onChange={e => setEditTags(e.target.value)} placeholder="prd, api" />
                    </label>
                  </div>
                  <Editor
                    label="Content (Markdown · @ to mention · drag, paste, or attach images/files)"
                    value={editBody}
                    set={setEditBody}
                    rows={14}
                    maxLength={100000}
                    mentionUsers={data.users.filter(u => u.id !== data.actor.id)}
                    onAttachFiles={async (attached, insertMarkdown) => {
                      for (const file of attached) {
                        const uploaded = await action.run(
                          () => uploadArticleFile(article.id, file, () => {}),
                          `Attached ${file.name}.`,
                        )
                        if (uploaded) {
                          const isImage = uploaded.mimeType.startsWith('image/')
                          const href = articleFileUrl(article.id, uploaded.id, isImage)
                          insertMarkdown(isImage ? `![${uploaded.fileName}](${href})` : `[${uploaded.fileName}](${href})`)
                        }
                      }
                    }}
                  />
                  <div className="actions">
                    <button type="submit" className="primary" disabled={action.pending || !editTitle.trim()}>
                      Save changes
                    </button>
                    <button type="button" className="secondary" onClick={() => setEditing(false)}>
                      Cancel
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  <h1 style={{ fontSize: 'clamp(22px, 2.3vw, 28px)', lineHeight: 1.25 }}>{article.title}</h1>
                  <div className="actions" style={{ gap: 10, fontSize: 12, color: 'var(--ink-2)' }}>
                    <span className="actions" style={{ gap: 6 }}>
                      <Avatar name={article.author.name} size={20} />
                      <span>By {article.author.name}</span>
                    </span>
                    <span>·</span>
                    <span>Last edited by {article.lastEditor.name} · {when(article.updatedAt, data.actor.timezone)}</span>
                    {article.tags.map(tag => (
                      <span className="pill" key={tag}>#{tag}</span>
                    ))}
                  </div>

                  <div className="separated">
                    {article.body ? (
                      <Markdown value={article.body} />
                    ) : (
                      <p className="muted">This article has no content yet. Click Edit to start writing.</p>
                    )}
                  </div>
                </>
              )}

              <section className="stack separated" style={{ gap: 10 }}>
                <div className="row">
                  <h2>Linked Issues ({article.linkedTasks.length})</h2>
                </div>
                {article.linkedTasks.length > 0 && (
                  <div className="stack" style={{ gap: 6 }}>
                    {article.linkedTasks.map(({ task: lt }) => (
                      <div className="row item" key={lt.id}>
                        <div className="actions grow" style={{ minWidth: 0 }}>
                          <IssueTypeIcon type={lt.issueType} size={14} />
                          <span className="issue-key-chip">{lt.issueKey}</span>
                          <button type="button" className="task-name" onClick={() => openTask(lt.issueKey)}>
                            {lt.title}
                          </button>
                        </div>
                        <div className="actions nowrap">
                          <StatusBadge status={lt.status} />
                          {!article.archivedAt && (
                            <button
                              type="button"
                              className="icon"
                              aria-label={'Unlink ' + lt.issueKey}
                              onClick={() => void action.run(() => linkArticleTask(article.id, lt.id, false), `Unlinked ${lt.issueKey}.`)}
                            >
                              <Unlink size={13} />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {!article.archivedAt && linkableIssues.length > 0 && (
                  <div className="row">
                    <div className="grow">
                      <SelectField
                        searchable
                        placeholder="Link an issue to this article…"
                        searchPlaceholder="Search by key or summary…"
                        options={linkableIssues}
                        value={linkIssueId}
                        onChange={setLinkIssueId}
                      />
                    </div>
                    <button
                      type="button"
                      disabled={!linkIssueId || action.pending}
                      onClick={async () => {
                        if (await action.run(() => linkArticleTask(article.id, linkIssueId, true), 'Issue linked.')) {
                          setLinkIssueId('')
                        }
                      }}
                    >
                      <Link2 size={14} /> Link issue
                    </button>
                  </div>
                )}
              </section>

              {article.children.length > 0 && (
                <section className="stack separated" style={{ gap: 8 }}>
                  <h2>Child Articles ({article.children.length})</h2>
                  <div className="kb-child-grid">
                    {article.children.map(child => (
                      <button
                        key={child.id}
                        type="button"
                        className="item row"
                        style={{ textAlign: 'left' }}
                        onClick={() => openArticle(base.key, child.articleKey)}
                      >
                        <span className="actions" style={{ gap: 6 }}>
                          <FileText size={14} color="var(--purple)" />
                          <strong>{child.title}</strong>
                        </span>
                        <span className="issue-key-chip">{child.articleKey}</span>
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </article>

            <section className="card issue-activity-card">
              <div className="issue-activity-head">
                <h2>Discussion &amp; Versions</h2>
                <div className="drawer-tabs" role="tablist">
                  {([
                    ['Comments', `Comments (${article.comments.length})`],
                    ['Attachments', `Attachments (${article.files.length})`],
                    ['History', `Version History (${article.revisions.length})`],
                  ] as const).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-pressed={tab === key}
                      onClick={() => setTab(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="issue-activity-body">
                {tab === 'Comments' && (
                  <div className="stack">
                    {!article.comments.length && <Empty>No comments on this article yet.</Empty>}
                    {article.comments.map(c => (
                      <div className="comment" key={c.id}>
                        <div className="row">
                          <div className="comment-by">
                            <Avatar name={c.author.name} size={24} />
                            <div>
                              <strong style={{ fontSize: 12.5 }}>{c.author.name}</strong>
                              <small>{when(c.createdAt, data.actor.timezone)}</small>
                            </div>
                          </div>
                          {(c.author.id === data.actor.id || data.actor.role === 'OWNER') && (
                            <button
                              type="button"
                              className="icon"
                              aria-label="Delete comment"
                              onClick={() => void action.run(() => deleteArticleComment(article.id, c.id), 'Comment deleted.')}
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                        <Markdown value={c.body} />
                      </div>
                    ))}
                    {!article.archivedAt && (
                      <form className="stack separated" onSubmit={submitComment}>
                        <Editor
                          label="Add a comment (@ to mention)"
                          placeholder="Share feedback on this article…"
                          value={commentBody}
                          set={setCommentBody}
                          rows={3}
                          mentionUsers={data.users.filter(u => u.id !== data.actor.id)}
                        />
                        <button type="submit" className="primary" disabled={!commentBody.trim() || action.pending}>
                          Post comment
                        </button>
                      </form>
                    )}
                  </div>
                )}

                {tab === 'Attachments' && (
                  <div className="stack">
                    {!article.files.length && <Empty>No attachments on this article yet. Drag or paste files into the editor to attach.</Empty>}
                    {article.files.map(file => {
                      const isImg = imageTypes.includes(file.mimeType)
                      return (
                        <div className="file-row" key={file.id}>
                          {isImg ? (
                            <button
                              type="button"
                              className="file-thumb-btn"
                              onClick={() => setPreviewImage({ id: file.id, name: file.fileName })}
                            >
                              <img src={articleFileUrl(article.id, file.id, true)} alt="" width={38} height={38} />
                            </button>
                          ) : (
                            <span className="file-icon"><FileText size={18} /></span>
                          )}
                          <div className="grow" style={{ minWidth: 0 }}>
                            <strong>{file.fileName}</strong>
                            <small>{Math.max(1, Math.round(file.size / 1024))} KB · {file.uploader.name}</small>
                          </div>
                          {isImg && (
                            <button type="button" className="icon" onClick={() => setPreviewImage({ id: file.id, name: file.fileName })}>
                              <Eye size={15} />
                            </button>
                          )}
                          <a className="button icon" href={articleFileUrl(article.id, file.id)}>
                            <Download size={15} />
                          </a>
                          {(data.actor.role === 'OWNER' || data.actor.id === file.uploader.id) && (
                            <button
                              type="button"
                              className="icon"
                              onClick={() => void action.run(() => removeArticleFile(article.id, file.id), 'File removed.')}
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}

                {tab === 'History' && (
                  <div className="stack">
                    {article.revisions.map(rev => (
                      <div className="row item" key={rev.id}>
                        <div className="actions">
                          <History size={14} color="var(--purple)" />
                          <div>
                            <strong>v{rev.version} · {rev.title}</strong>
                            <small>{rev.editor.name} · {when(rev.createdAt, data.actor.timezone)}</small>
                          </div>
                        </div>
                        <div className="actions">
                          <button type="button" className="secondary" onClick={() => setPreviewRev(rev)}>
                            View snapshot
                          </button>
                          {rev.version !== article.version && !article.archivedAt && (
                            <button
                              type="button"
                              disabled={action.pending}
                              onClick={() =>
                                void action.run(
                                  () => restoreArticleRevision(article.id, rev.id),
                                  `Restored v${rev.version}.`,
                                )
                              }
                            >
                              <RotateCcw size={13} /> Restore
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </>
        ) : null}
      </div>

      {showKbSettings && (
        <KnowledgeBaseDialog
          data={data}
          editing={base}
          close={() => setShowKbSettings(false)}
          onSaved={updated => {
            if (updated.key !== base.key) openKnowledgeBase(updated.key)
          }}
        />
      )}

      {createOpts && (
        <CreateArticleDialog
          knowledgeBases={bases}
          initialKbId={base.id}
          initialParentId={createOpts.parentId}
          parentCandidates={treeArticles}
          initialTemplateId={createOpts.templateId}
          close={() => setCreateOpts(null)}
          onCreated={(kbKey, aKey) => openArticle(kbKey, aKey)}
        />
      )}

      {previewRev && article && (
        <Dialog title={`v${previewRev.version} · ${previewRev.title}`} wide close={() => setPreviewRev(null)}>
          <div className="stack">
            <small>Saved by {previewRev.editor.name} · {when(previewRev.createdAt, data.actor.timezone)}</small>
            <div className="item">
              <Markdown value={previewRev.body || '_Empty body_'} />
            </div>
            {previewRev.version !== article.version && (
              <div className="modal-footer">
                <button
                  type="button"
                  className="primary"
                  onClick={async () => {
                    const ok = await action.run(
                      () => restoreArticleRevision(article.id, previewRev.id),
                      `Restored v${previewRev.version}.`,
                    )
                    if (ok) setPreviewRev(null)
                  }}
                >
                  <RotateCcw size={14} /> Restore this version
                </button>
              </div>
            )}
          </div>
        </Dialog>
      )}

      {previewImage && article && (
        <Dialog title={previewImage.name} wide close={() => setPreviewImage(null)}>
          <img
            src={articleFileUrl(article.id, previewImage.id, true)}
            alt={previewImage.name}
            style={{ maxWidth: '100%', maxHeight: '72vh', objectFit: 'contain', borderRadius: 8 }}
          />
        </Dialog>
      )}

      {confirmMode === 'archive' && article && (
        <ConfirmDialog
          title="Archive article"
          message={`Archive "${article.title}" (${article.articleKey})?`}
          confirmLabel="Archive"
          danger
          pending={action.pending}
          onCancel={() => setConfirmMode(null)}
          onConfirm={() => {
            setConfirmMode(null)
            void action.run(() => archiveArticle(article.id, true), 'Article archived.')
          }}
        />
      )}

      {confirmMode === 'discard' && article && (
        <ConfirmDialog
          title="Discard draft article"
          message={`Permanently delete draft "${article.title}"? This cannot be undone.`}
          confirmLabel="Discard"
          danger
          pending={action.pending}
          onCancel={() => setConfirmMode(null)}
          onConfirm={async () => {
            setConfirmMode(null)
            if (await action.run(() => deleteArticleDraft(article.id), 'Draft discarded.')) {
              openKnowledgeBase(base.key)
            }
          }}
        />
      )}
    </div>
  )
}
