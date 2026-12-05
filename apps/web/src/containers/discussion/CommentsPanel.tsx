import { useQuery } from '@tanstack/react-query'
import { File as FileIcon, Trash2, X } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Avatar } from '../../components/common/Avatar'
import { ConfirmDialog } from '../../components/common/ConfirmDialog'
import { Empty, Feedback } from '../../components/common/Feedback'
import { Editor, extractMentionIds, Markdown } from '../../components/common/RichText'
import { FileRow } from '../../components/discussion/FileRow'
import { useAction } from '../../hooks/useAction'
import { upload } from '../../services/attachments/attachments.api'
import { deleteComment, listComments, saveComment } from '../../services/discussion/discussion.api'
import { type Comment } from '../../types/discussion'
import { type TaskDetails } from '../../types/tasks'
import { type Workspace } from '../../types/workspace'
import { when } from '../../utils/format'

function QueuedFileChip({ file, onRemove }: { file: File; onRemove: () => void }) {
  const isImage = file.type.startsWith('image/')
  const [previewUrl, setPreviewUrl] = useState('')

  useEffect(() => {
    if (!isImage) return
    const objectUrl = URL.createObjectURL(file)
    setPreviewUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [file, isImage])

  return (
    <span className="editor-attach-chip">
      {isImage && previewUrl ? <img src={previewUrl} alt={file.name} /> : <FileIcon size={14} color="var(--blue)" />}
      <span className="editor-attach-name">{file.name}</span>
      <small>{Math.max(1, Math.round(file.size / 1024))} KB</small>
      <button
        type="button"
        className="icon ghost"
        style={{ width: 18, minWidth: 18, height: 18, minHeight: 18, padding: 0 }}
        aria-label={'Remove ' + file.name}
        onClick={onRemove}
      >
        <X size={11} />
      </button>
    </span>
  )
}

export function CommentsPanel({ task, data }: { task: TaskDetails; data: Workspace }) {
  const [offset, setOffset] = useState(0)
  const [body, setBody] = useState('')
  const [editing, setEditing] = useState('')
  const [queuedFiles, setQueuedFiles] = useState<File[]>([])
  const [confirmDelete, setConfirmDelete] = useState<Comment | null>(null)
  const action = useAction()
  const query = useQuery({ queryKey: ['comments', task.id, offset], queryFn: () => listComments(task.id, offset) })

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const filesToUpload = [...queuedFiles]
    const trimmed = body.trim()
    if (!trimmed && !filesToUpload.length) return
    const finalBody = trimmed || filesToUpload.map(f => `[${f.name}]`).join(' ')
    const mentionedIds = extractMentionIds(finalBody, data.users, data.actor.id)

    const result = await action.run(async () => {
      const saved = await saveComment(task.id, editing, finalBody, mentionedIds)
      const targetCommentId = editing || saved.id
      for (const file of filesToUpload) {
        await upload(task.id, file, () => {}, targetCommentId)
      }
      return saved
    }, editing ? 'Comment updated.' : 'Comment posted.')

    if (result) {
      setBody('')
      setEditing('')
      setQueuedFiles([])
    }
  }

  return (
    <section className="stack">
      {query.isPending && <p>Loading comments…</p>}
      {query.data?.items.length === 0 && <Empty>No comments yet. Start the discussion below.</Empty>}
      {query.data?.items.map(comment => (
        <article className="comment" key={comment.id}>
          <div className="row">
            <div className="comment-by">
              <Avatar name={comment.author.name} size={26} />
              <div>
                <strong style={{ fontSize: 12.5 }}>{comment.author.name}</strong>
                <small>
                  {when(comment.createdAt, data.actor.timezone)}
                  {comment.editedAt ? ' · Edited' : ''}
                </small>
              </div>
            </div>
            <div className="actions">
              {comment.author.id === data.actor.id && !task.archivedAt && (
                <button
                  type="button"
                  className="ghost"
                  style={{ minHeight: 26, padding: '0 8px' }}
                  onClick={() => {
                    setEditing(comment.id)
                    setBody(comment.body)
                    setQueuedFiles([])
                  }}
                >
                  Edit
                </button>
              )}
              {(comment.author.id === data.actor.id || data.actor.role === 'OWNER') && (
                <button
                  type="button"
                  className="icon"
                  aria-label="Delete comment"
                  onClick={() => setConfirmDelete(comment)}
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          </div>
          <Markdown value={comment.body} />
          {comment.files.map(file => (
            <FileRow key={file.id} id={task.id} file={file} data={data} action={action} />
          ))}
        </article>
      ))}

      {(offset > 0 || (query.data?.next !== null && query.data?.next !== undefined)) && (
        <div className="actions">
          <button disabled={!offset} onClick={() => setOffset(Math.max(0, offset - 50))}>Previous</button>
          <button disabled={query.data?.next == null} onClick={() => setOffset(query.data?.next ?? offset)}>Next</button>
        </div>
      )}

      {!task.archivedAt && !task.draft && (
        <form
          className="stack separated"
          onSubmit={submit}
          onKeyDown={event => {
            if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && (body.trim() || queuedFiles.length) && !action.pending) {
              event.currentTarget.requestSubmit()
            }
          }}
        >
          <Editor
            label={editing ? 'Edit comment' : 'Write a comment (@ to mention · drag, paste, or attach files · ⌘+Enter to send)'}
            placeholder="Write a comment… Type @ to mention, paste screenshots, or drop files"
            value={body}
            set={setBody}
            rows={3}
            mentionUsers={data.users.filter(user => user.id !== data.actor.id)}
            onAttachFiles={files => setQueuedFiles(prev => [...prev, ...files])}
            footer={
              queuedFiles.length > 0 ? (
                <div className="editor-attachments">
                  {queuedFiles.map((file, idx) => (
                    <QueuedFileChip
                      key={file.name + '-' + idx}
                      file={file}
                      onRemove={() => setQueuedFiles(prev => prev.filter((_, i) => i !== idx))}
                    />
                  ))}
                </div>
              ) : undefined
            }
          />
          <div className="actions">
            <button className="primary" disabled={(!body.trim() && !queuedFiles.length) || action.pending}>
              {editing ? 'Save changes' : 'Post comment'}
            </button>
            {editing && (
              <button
                type="button"
                onClick={() => {
                  setEditing('')
                  setBody('')
                  setQueuedFiles([])
                }}
              >
                Cancel edit
              </button>
            )}
          </div>
        </form>
      )}
      <Feedback value={action.feedback || query.error?.message} />

      {confirmDelete && (
        <ConfirmDialog
          title="Delete comment"
          message="Delete this comment and its attachments? This cannot be undone."
          confirmLabel="Delete"
          danger
          pending={action.pending}
          onCancel={() => setConfirmDelete(null)}
          onConfirm={() => {
            const target = confirmDelete
            setConfirmDelete(null)
            void action.run(() => deleteComment(task.id, target.id), 'Comment deleted.')
          }}
        />
      )}
    </section>
  )
}
