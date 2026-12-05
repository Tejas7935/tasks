import { AtSign, Bold, Italic, Link2, List as ListIcon, Paperclip } from 'lucide-react'
import { useId, useMemo, useRef, useState, type ReactNode } from 'react'
import ReactMarkdown from 'react-markdown'
import type { Person } from '../../types/workspace'
import { Avatar } from './Avatar'

export function Markdown({ value }: { value: string }) {
  return (
    <div className="markdown">
      <ReactMarkdown
        skipHtml
        components={{
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noreferrer">
              {children}
            </a>
          ),
        }}
      >
        {value}
      </ReactMarkdown>
    </div>
  )
}

export function extractMentionIds(text: string, users: Person[], excludeUserId?: string) {
  const lower = text.toLowerCase()
  return users
    .filter(user => user.id !== excludeUserId && lower.includes('@' + user.name.toLowerCase()))
    .map(user => user.id)
}

function clipboardFilesFrom(data: DataTransfer | null): File[] {
  if (!data) return []
  const collected: File[] = []
  const items = Array.from(data.items ?? [])
  for (const item of items) {
    if (item.kind !== 'file') continue
    const file = item.getAsFile()
    if (!file || file.size <= 0) continue
    if (!file.name || file.name === 'image.png' || file.name === 'blob') {
      const ext = file.type.split('/')[1] || 'png'
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
      collected.push(new File([file], `pasted-${stamp}.${ext}`, { type: file.type || 'image/png' }))
    } else {
      collected.push(file)
    }
  }
  if (!collected.length && data.files?.length) {
    return Array.from(data.files).filter(f => f.size > 0)
  }
  return collected
}

export function Editor({
  label,
  name,
  value,
  set,
  rows = 4,
  maxLength,
  placeholder,
  mentionUsers,
  onAttachFiles,
  footer,
}: {
  label: string
  name?: string
  value: string
  set: (value: string) => void
  rows?: number
  maxLength?: number
  placeholder?: string
  mentionUsers?: Person[]
  onAttachFiles?: (files: File[], insertMarkdown: (snippet: string) => void) => void | Promise<void>
  footer?: ReactNode
}) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const valueRef = useRef(value)
  valueRef.current = value

  const id = useId()
  const [mentionAnchor, setMentionAnchor] = useState<{ start: number; end: number; query: string } | null>(null)
  const [highlightIndex, setHighlightIndex] = useState(0)
  const [linkOpen, setLinkOpen] = useState(false)
  const [linkText, setLinkText] = useState('')
  const [linkUrl, setLinkUrl] = useState('')
  const [linkSelection, setLinkSelection] = useState<{ from: number; to: number }>({ from: 0, to: 0 })
  const [dropping, setDropping] = useState(false)

  const mentionCandidates = useMemo(() => {
    if (!mentionAnchor || !mentionUsers?.length) return []
    const q = mentionAnchor.query.trim().toLowerCase()
    return mentionUsers
      .filter(user => !q || user.name.toLowerCase().includes(q) || user.email.toLowerCase().includes(q))
      .slice(0, 8)
  }, [mentionAnchor, mentionUsers])

  const mentionOpen = Boolean(mentionAnchor && mentionCandidates.length > 0)

  function syncMentionTrigger(nextValue: string, caret: number | null) {
    if (!mentionUsers?.length || caret == null) {
      setMentionAnchor(null)
      return
    }
    const before = nextValue.slice(0, caret)
    const match = before.match(/(?:^|\s)@([^@\n]{0,24})$/)
    if (!match) {
      setMentionAnchor(null)
      return
    }
    const start = before.lastIndexOf('@')
    setMentionAnchor({ start, end: caret, query: match[1] ?? '' })
    setHighlightIndex(0)
  }

  function insertMention(user: Person) {
    if (!mentionAnchor || !ref.current) return
    const area = ref.current
    const inserted = '@' + user.name + ' '
    const nextValue = value.slice(0, mentionAnchor.start) + inserted + value.slice(mentionAnchor.end)
    const nextCaret = mentionAnchor.start + inserted.length
    set(nextValue)
    setMentionAnchor(null)
    requestAnimationFrame(() => {
      area.focus()
      area.setSelectionRange(nextCaret, nextCaret)
    })
  }

  function insertAtCursor(snippet: string) {
    const area = ref.current
    const current = valueRef.current
    const from = area ? area.selectionStart : current.length
    const to = area ? area.selectionEnd : current.length
    const needsLeadSpace = from > 0 && !/[\s\n]$/.test(current.slice(0, from))
    const textToInsert = (needsLeadSpace ? '\n' : '') + snippet
    const next = current.slice(0, from) + textToInsert + current.slice(to)
    valueRef.current = next
    set(next)
    requestAnimationFrame(() => {
      if (!area) return
      const pos = from + textToInsert.length
      area.focus()
      area.setSelectionRange(pos, pos)
    })
  }

  function triggerAtFromToolbar() {
    const area = ref.current
    if (!area) return
    const from = area.selectionStart
    const to = area.selectionEnd
    const needsSpace = from > 0 && !/\s/.test(value[from - 1] ?? '')
    const prefix = needsSpace ? ' @' : '@'
    const nextValue = value.slice(0, from) + prefix + value.slice(to)
    const caret = from + prefix.length
    set(nextValue)
    requestAnimationFrame(() => {
      area.focus()
      area.setSelectionRange(caret, caret)
      syncMentionTrigger(nextValue, caret)
    })
  }

  function openLinkPrompt() {
    const area = ref.current
    const from = area ? area.selectionStart : value.length
    const to = area ? area.selectionEnd : value.length
    const selected = value.slice(from, to)
    setLinkSelection({ from, to })
    setLinkText(selected)
    setLinkUrl(/^https?:\/\//i.test(selected.trim()) ? selected.trim() : '')
    setLinkOpen(prev => !prev)
  }

  function insertLink() {
    const url = linkUrl.trim()
    if (!url) return
    const safeUrl = /^https?:\/\/|^\//i.test(url) ? url : `https://${url}`
    const labelText = linkText.trim() || safeUrl
    const markdown = `[${labelText}](${safeUrl})`
    const nextValue = value.slice(0, linkSelection.from) + markdown + value.slice(linkSelection.to)
    set(nextValue)
    setLinkOpen(false)
    setLinkText('')
    setLinkUrl('')
    requestAnimationFrame(() => {
      const area = ref.current
      if (!area) return
      const caret = linkSelection.from + markdown.length
      area.focus()
      area.setSelectionRange(caret, caret)
    })
  }

  function apply(start: string, end: string, defaultText: string) {
    const area = ref.current!
    const from = area.selectionStart
    const to = area.selectionEnd
    const selection = value.slice(from, to) || defaultText
    set(value.slice(0, from) + start + selection + end + value.slice(to))
    requestAnimationFrame(() => {
      area.focus()
      area.setSelectionRange(from + start.length, from + start.length + selection.length)
    })
  }

  function forwardFiles(files: File[]) {
    if (!onAttachFiles || !files.length) return
    const valid = files.filter(f => f.size > 0 && f.size <= 20 * 1024 * 1024)
    if (valid.length) void onAttachFiles(valid, insertAtCursor)
  }

  return (
    <div className="editor">
      {label && <label htmlFor={id}>{label}</label>}
      <div
        className={'editor-box' + (dropping ? ' dropping' : '')}
        onDragOver={event => {
          if (!onAttachFiles) return
          if (event.dataTransfer.types.includes('Files')) {
            event.preventDefault()
            setDropping(true)
          }
        }}
        onDragLeave={() => setDropping(false)}
        onDrop={event => {
          if (!onAttachFiles) return
          const dropped = Array.from(event.dataTransfer.files ?? [])
          setDropping(false)
          if (!dropped.length) return
          event.preventDefault()
          forwardFiles(dropped)
        }}
      >
        <div className="editor-tools">
          <button type="button" className="icon" title="Bold" aria-label="Bold" onClick={() => apply('**', '**', 'bold text')}>
            <Bold size={16} />
          </button>
          <button type="button" className="icon" title="Italic" aria-label="Italic" onClick={() => apply('*', '*', 'italic text')}>
            <Italic size={16} />
          </button>
          <button type="button" className="icon" title="List item" aria-label="List item" onClick={() => apply('\n- ', '', 'list item')}>
            <ListIcon size={16} />
          </button>
          <button type="button" className="icon" title="Insert link" aria-label="Insert link" onClick={openLinkPrompt}>
            <Link2 size={16} />
          </button>
          {mentionUsers && mentionUsers.length > 0 && (
            <button
              type="button"
              className="icon"
              title="Mention teammate (@)"
              aria-label="Mention teammate"
              onClick={triggerAtFromToolbar}
            >
              <AtSign size={15} />
            </button>
          )}
          {onAttachFiles && (
            <>
              <button
                type="button"
                className="icon"
                title="Attach files (or drag & drop / paste)"
                aria-label="Attach files"
                onClick={() => fileInputRef.current?.click()}
              >
                <Paperclip size={15} />
              </button>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                hidden
                onChange={event => {
                  forwardFiles(Array.from(event.target.files ?? []))
                  event.target.value = ''
                }}
              />
            </>
          )}
        </div>

        {linkOpen && (
          <div className="editor-link-popover" role="dialog" aria-label="Insert link">
            <input
              type="url"
              autoFocus
              placeholder="Paste URL (https://…)"
              value={linkUrl}
              onChange={event => setLinkUrl(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  event.stopPropagation()
                  insertLink()
                } else if (event.key === 'Escape') {
                  event.preventDefault()
                  event.stopPropagation()
                  setLinkOpen(false)
                }
              }}
            />
            <input
              type="text"
              placeholder="Link text (optional)"
              value={linkText}
              onChange={event => setLinkText(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  event.stopPropagation()
                  insertLink()
                } else if (event.key === 'Escape') {
                  event.preventDefault()
                  event.stopPropagation()
                  setLinkOpen(false)
                }
              }}
            />
            <div className="actions">
              <button type="button" className="primary" style={{ minHeight: 28, fontSize: 12 }} disabled={!linkUrl.trim()} onClick={insertLink}>
                Insert
              </button>
              <button type="button" className="secondary" style={{ minHeight: 28, fontSize: 12 }} onClick={() => setLinkOpen(false)}>
                Cancel
              </button>
            </div>
          </div>
        )}

        {mentionOpen && (
          <div className="editor-mention-menu" role="listbox" aria-label="Mention teammate">
            {mentionCandidates.map((user, index) => (
              <button
                key={user.id}
                type="button"
                role="option"
                aria-selected={index === highlightIndex}
                className={'popover-option' + (index === highlightIndex ? ' active' : '')}
                onMouseDown={event => {
                  event.preventDefault()
                  insertMention(user)
                }}
                onMouseEnter={() => setHighlightIndex(index)}
              >
                <Avatar name={user.name} size={22} />
                <span className="ui-popover-option-copy">
                  <span>{user.name}</span>
                  <small>{user.email}</small>
                </span>
              </button>
            ))}
          </div>
        )}

        <textarea
          ref={ref}
          id={id}
          name={name}
          maxLength={maxLength}
          placeholder={placeholder}
          value={value}
          rows={rows}
          onChange={event => {
            const nextValue = event.target.value
            set(nextValue)
            syncMentionTrigger(nextValue, event.target.selectionStart)
          }}
          onClick={event => syncMentionTrigger(value, event.currentTarget.selectionStart)}
          onBlur={() => {
            setTimeout(() => setMentionAnchor(null), 120)
          }}
          onPaste={event => {
            const pastedFiles = clipboardFilesFrom(event.clipboardData)
            if (pastedFiles.length && onAttachFiles) {
              event.preventDefault()
              forwardFiles(pastedFiles)
              return
            }
            const area = ref.current
            const pastedText = event.clipboardData?.getData('text/plain')?.trim() ?? ''
            if (area && area.selectionStart !== area.selectionEnd && /^https?:\/\/\S+$/i.test(pastedText)) {
              event.preventDefault()
              const from = area.selectionStart
              const to = area.selectionEnd
              const labelText = value.slice(from, to)
              const md = `[${labelText}](${pastedText})`
              const nextValue = value.slice(0, from) + md + value.slice(to)
              set(nextValue)
              requestAnimationFrame(() => {
                const caret = from + md.length
                area.focus()
                area.setSelectionRange(caret, caret)
              })
            }
          }}
          onKeyDown={event => {
            if (!mentionOpen) return
            if (event.key === 'ArrowDown') {
              event.preventDefault()
              setHighlightIndex(prev => (prev + 1) % mentionCandidates.length)
            } else if (event.key === 'ArrowUp') {
              event.preventDefault()
              setHighlightIndex(prev => (prev - 1 + mentionCandidates.length) % mentionCandidates.length)
            } else if (event.key === 'Enter' || event.key === 'Tab') {
              event.preventDefault()
              event.stopPropagation()
              const picked = mentionCandidates[highlightIndex]
              if (picked) insertMention(picked)
            } else if (event.key === 'Escape') {
              event.preventDefault()
              event.stopPropagation()
              setMentionAnchor(null)
            }
          }}
        />

        {footer}
      </div>
    </div>
  )
}
