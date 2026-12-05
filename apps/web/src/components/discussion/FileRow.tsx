import { Download, Eye, File, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { type Action } from '../../hooks/useAction'
import { deleteAttachment, downloadUrl } from '../../services/attachments/attachments.api'
import { type FileEntry } from '../../types/discussion'
import { type Workspace } from '../../types/workspace'
import { when } from '../../utils/format'
import { ConfirmDialog } from '../common/ConfirmDialog'
import { Dialog } from '../common/Dialog'

const imageTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']

export function FileRow({
  id,
  file,
  data,
  action,
  showCommentBadge = false,
}: {
  id: string
  file: FileEntry
  data: Workspace
  action: Action
  showCommentBadge?: boolean
}) {
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)
  const isImage = imageTypes.includes(file.mimeType)

  return (
    <>
      <div className="file-row">
        {isImage ? (
          <button
            type="button"
            className="file-thumb-btn"
            onClick={() => setPreviewOpen(true)}
            aria-label={'Preview ' + file.fileName}
            title="Preview image"
          >
            <img src={downloadUrl(id, file.id, true)} alt="" width={38} height={38} loading="lazy" />
          </button>
        ) : (
          <span className="file-icon"><File size={18} /></span>
        )}
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="actions" style={{ gap: 6 }}>
            {isImage ? (
              <button type="button" className="task-name" onClick={() => setPreviewOpen(true)}>
                {file.fileName}
              </button>
            ) : (
              <a href={downloadUrl(id, file.id)}>{file.fileName}</a>
            )}
            {showCommentBadge && file.commentId && <span className="pill">From comment</span>}
          </div>
          <small>{Math.max(1, Math.round(file.size / 1024))} KB · {file.uploader.name} · {when(file.createdAt, data.actor.timezone)}</small>
        </div>
        {isImage && (
          <button
            type="button"
            className="icon"
            aria-label={'Preview ' + file.fileName}
            title="Preview"
            onClick={() => setPreviewOpen(true)}
          >
            <Eye size={15} />
          </button>
        )}
        <a className="button icon" href={downloadUrl(id, file.id)} aria-label={'Download ' + file.fileName} title="Download">
          <Download size={15} />
        </a>
        {(data.actor.role === 'OWNER' || data.actor.id === file.uploader.id) && (
          <button
            type="button"
            className="icon"
            aria-label={'Remove ' + file.fileName}
            onClick={() => setConfirmRemove(true)}
          >
            <Trash2 size={15} />
          </button>
        )}
      </div>

      {previewOpen && isImage && (
        <Dialog title={file.fileName} wide close={() => setPreviewOpen(false)}>
          <div className="stack" style={{ gap: 12 }}>
            <img
              src={downloadUrl(id, file.id, true)}
              alt={file.fileName}
              style={{ maxWidth: '100%', maxHeight: '70vh', objectFit: 'contain', borderRadius: 8, background: 'var(--surface-3)' }}
            />
            <div className="row">
              <small>{Math.max(1, Math.round(file.size / 1024))} KB · Uploaded by {file.uploader.name}</small>
              <a className="button secondary" href={downloadUrl(id, file.id)}>
                <Download size={14} /> Download
              </a>
            </div>
          </div>
        </Dialog>
      )}

      {confirmRemove && (
        <ConfirmDialog
          title="Remove attachment"
          message={`Remove “${file.fileName}”? This file will no longer be accessible.`}
          confirmLabel="Remove"
          danger
          pending={action.pending}
          onCancel={() => setConfirmRemove(false)}
          onConfirm={() => {
            setConfirmRemove(false)
            void action.run(() => deleteAttachment(id, file.id), 'File removed.')
          }}
        />
      )}
    </>
  )
}
