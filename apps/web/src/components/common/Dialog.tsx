import { X } from 'lucide-react'
import { useEffect, useId, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

export function Dialog({
  title,
  close,
  children,
  drawer = false,
  wide = false,
  maximized = false,
  headerActions,
}: {
  title: string
  close: () => void
  children: ReactNode
  drawer?: boolean
  wide?: boolean
  maximized?: boolean
  headerActions?: ReactNode
}) {
  const id = useId()

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      // Let open Radix popovers handle Escape first without closing the modal underneath.
      if (document.querySelector('[data-radix-popper-content-wrapper]')) return
      const dialogs = document.querySelectorAll('[data-modal-dialog="true"]')
      const top = dialogs[dialogs.length - 1]
      if (top && top.getAttribute('aria-labelledby') === id) {
        event.stopPropagation()
        close()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [close, id])

  const classes = ['dialog', 'portal-dialog']
  if (drawer) classes.push('drawer')
  if (wide) classes.push('wide')
  if (maximized) classes.push('maximized')

  return createPortal(
    <div className={'modal-backdrop' + (drawer ? ' is-drawer' : '')} onMouseDown={event => {
      if (event.target === event.currentTarget) close()
    }}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        data-modal-dialog="true"
        className={classes.join(' ')}
      >
        <div className="dialog-heading">
          <h1 id={id}>{title}</h1>
          <div className="actions nowrap">
            {headerActions}
            <button type="button" className="icon" aria-label="Close" onClick={close}>
              <X size={18} />
            </button>
          </div>
        </div>
        <div className="dialog-content">{children}</div>
      </div>
    </div>,
    document.body,
  )
}
