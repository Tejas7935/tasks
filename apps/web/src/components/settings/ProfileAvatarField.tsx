import { Camera, Trash2, UploadCloud } from 'lucide-react'
import { useRef, useState } from 'react'
import { type Action } from '../../hooks/useAction'
import { removeAvatar, uploadAvatar } from '../../services/workspace/workspace.api'
import type { Actor } from '../../types/workspace'
import { ACCEPTED_IMAGE_TYPES, normalizeSquareImage } from '../../utils/image'
import { Avatar } from '../common/Avatar'

export function ProfileAvatarField({ actor, action }: { actor: Actor; action: Action }) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)

  async function handleFile(file: File | undefined) {
    if (!file) return
    if (!ACCEPTED_IMAGE_TYPES.has(file.type)) {
      action.setFeedback('Please choose a PNG, JPEG, WebP, or GIF image.')
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      action.setFeedback('Profile photo must be 5 MB or smaller.')
      return
    }
    const processed = await normalizeSquareImage(file, 256, 'avatar')
    await action.run(() => uploadAvatar(processed), 'Profile photo updated.')
  }

  return (
    <div
      className={'row item' + (dragging ? ' avatar-drop-active' : '')}
      style={{
        alignItems: 'center',
        borderStyle: dragging ? 'dashed' : 'solid',
        borderColor: dragging ? 'var(--blue)' : undefined,
        background: dragging ? 'var(--blue-50)' : undefined,
      }}
      onDragOver={event => {
        event.preventDefault()
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={event => {
        event.preventDefault()
        setDragging(false)
        void handleFile(event.dataTransfer.files?.[0])
      }}
    >
      <div className="actions" style={{ gap: 14 }}>
        <div style={{ position: 'relative' }}>
          <Avatar name={actor.name} src={actor.avatarUrl} size={60} />
          <button
            type="button"
            className="icon"
            aria-label="Change profile photo"
            title="Change profile photo"
            disabled={action.pending}
            onClick={() => inputRef.current?.click()}
            style={{
              position: 'absolute',
              right: -4,
              bottom: -4,
              width: 24,
              minWidth: 24,
              height: 24,
              minHeight: 24,
              borderRadius: '50%',
              boxShadow: 'var(--shadow-sm)',
            }}
          >
            <Camera size={12} />
          </button>
        </div>
        <div className="stack" style={{ gap: 2 }}>
          <strong style={{ fontSize: 13 }}>Profile photo</strong>
          <small>
            Displayed everywhere across issues, comments, mentions, and teams. Drop an image here or upload.
          </small>
        </div>
      </div>

      <div className="actions" style={{ gap: 6 }}>
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          hidden
          onChange={event => {
            const picked = event.target.files?.[0]
            event.target.value = ''
            void handleFile(picked)
          }}
        />
        <button
          type="button"
          disabled={action.pending}
          onClick={() => inputRef.current?.click()}
        >
          <UploadCloud size={14} /> {actor.avatarUrl ? 'Change photo' : 'Upload photo'}
        </button>
        {actor.avatarUrl && (
          <button
            type="button"
            className="ghost danger"
            aria-label="Remove profile photo"
            disabled={action.pending}
            onClick={() => void action.run(() => removeAvatar(), 'Profile photo removed.')}
          >
            <Trash2 size={14} /> Remove
          </button>
        )}
      </div>
    </div>
  )
}
