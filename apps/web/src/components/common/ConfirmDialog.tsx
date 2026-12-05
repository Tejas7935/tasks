import { Dialog } from './Dialog'

export function ConfirmDialog({
  title,
  message,
  confirmLabel = 'Confirm',
  danger = false,
  pending = false,
  onConfirm,
  onCancel,
}: {
  title: string
  message: string
  confirmLabel?: string
  danger?: boolean
  pending?: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  return (
    <Dialog title={title} close={onCancel}>
      <div className="stack">
        <p className="muted">{message}</p>
        <div className="actions" style={{ justifyContent: 'flex-end' }}>
          <button type="button" onClick={onCancel} disabled={pending}>Cancel</button>
          <button type="button" className={danger ? 'danger' : 'primary'} onClick={onConfirm} disabled={pending}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </Dialog>
  )
}
