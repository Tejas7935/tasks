import { FileText } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useAction } from '../../hooks/useAction'
import { createArticle } from '../../services/knowledge/knowledge.api'
import {
  ARTICLE_TEMPLATES,
  type ArticleSummary,
  type ArticleTemplate,
  type KnowledgeBaseSummary,
} from '../../types/knowledge'
import { Dialog } from '../common/Dialog'
import { Feedback } from '../common/Feedback'
import { SelectField } from '../ui/SelectField'

export function CreateArticleDialog({
  knowledgeBases,
  initialKbId,
  initialParentId,
  parentCandidates = [],
  initialTemplateId = 'blank',
  linkedTaskId,
  close,
  onCreated,
}: {
  knowledgeBases: KnowledgeBaseSummary[]
  initialKbId?: string
  initialParentId?: string
  parentCandidates?: ArticleSummary[]
  initialTemplateId?: ArticleTemplate['id']
  linkedTaskId?: string
  close: () => void
  onCreated: (kbKey: string, articleKey: string) => void
}) {
  const action = useAction()
  const initialTemplate = ARTICLE_TEMPLATES.find(t => t.id === initialTemplateId) ?? ARTICLE_TEMPLATES[0]!

  const [kbId, setKbId] = useState(initialKbId ?? knowledgeBases[0]?.id ?? '')
  const [parentId, setParentId] = useState(initialParentId ?? '')
  const [templateId, setTemplateId] = useState<ArticleTemplate['id']>(initialTemplate.id)
  const [title, setTitle] = useState(initialTemplate.defaultTitle)
  const [body, setBody] = useState(initialTemplate.body)
  const [tags, setTags] = useState(initialTemplate.tags.join(', '))
  const [draft, setDraft] = useState(false)

  function applyTemplate(nextId: ArticleTemplate['id']) {
    const tpl = ARTICLE_TEMPLATES.find(t => t.id === nextId)
    if (!tpl) return
    setTemplateId(nextId)
    setTitle(tpl.defaultTitle)
    setBody(tpl.body)
    setTags(tpl.tags.join(', '))
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!kbId || !title.trim()) return
    const tagList = tags.split(',').map(t => t.trim()).filter(Boolean)
    const res = await action.run(
      () =>
        createArticle({
          knowledgeBaseId: kbId,
          parentId: parentId || null,
          title: title.trim(),
          body,
          tags: tagList,
          draft,
          linkedTaskIds: linkedTaskId ? [linkedTaskId] : [],
        }),
      draft ? 'Draft article saved.' : 'Article created.',
    )
    if (res) {
      const kb = knowledgeBases.find(item => item.id === kbId)
      const kbKey = kb?.key ?? res.articleKey.split('-')[0] ?? 'KB'
      close()
      onCreated(kbKey, res.articleKey)
    }
  }

  return (
    <Dialog title="New Knowledge Article" wide close={close}>
      <form className="stack" onSubmit={submit}>
        <div className="stack" style={{ gap: 6 }}>
          <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-2)' }}>Template</span>
          <div className="kb-template-grid">
            {ARTICLE_TEMPLATES.map(tpl => (
              <button
                key={tpl.id}
                type="button"
                className={'kb-template-btn' + (templateId === tpl.id ? ' active' : '')}
                onClick={() => applyTemplate(tpl.id)}
              >
                <div className="actions" style={{ gap: 6 }}>
                  <FileText size={13} />
                  <strong>{tpl.name}</strong>
                </div>
                <small>{tpl.description}</small>
              </button>
            ))}
          </div>
        </div>

        <div className="form-grid">
          <div className="task-field">
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-2)' }}>Knowledge Base *</span>
            <SelectField
              ariaLabel="Knowledge Base"
              searchable
              options={knowledgeBases.map(kb => ({ value: kb.id, label: `${kb.name} (${kb.key})`, color: kb.color }))}
              value={kbId}
              onChange={next => {
                setKbId(next)
                setParentId('')
              }}
            />
          </div>

          {parentCandidates.length > 0 && kbId === initialKbId && (
            <div className="task-field">
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-2)' }}>Parent article (optional)</span>
              <SelectField
                ariaLabel="Parent article"
                searchable
                clearable
                clearLabel="Top-level article"
                placeholder="Top-level article"
                options={parentCandidates.map(a => ({ value: a.id, label: `${a.articleKey} · ${a.title}` }))}
                value={parentId}
                onChange={setParentId}
              />
            </div>
          )}
        </div>

        <label>
          Article title *
          <input
            required
            autoFocus
            maxLength={200}
            placeholder="e.g. Payment Service Runbook"
            value={title}
            onChange={e => setTitle(e.target.value)}
          />
        </label>

        <label>
          Tags (comma separated)
          <input
            placeholder="architecture, prd, q1"
            value={tags}
            onChange={e => setTags(e.target.value)}
          />
        </label>

        <label className="check">
          <input type="checkbox" checked={draft} onChange={e => setDraft(e.target.checked)} />
          Save as personal draft (only visible to you until published)
        </label>

        <Feedback value={action.feedback} />

        <div className="modal-footer">
          <button type="button" onClick={close} disabled={action.pending}>
            Cancel
          </button>
          <button type="submit" className="primary" disabled={action.pending || !kbId || !title.trim()}>
            Create &amp; open editor
          </button>
        </div>
      </form>
    </Dialog>
  )
}
