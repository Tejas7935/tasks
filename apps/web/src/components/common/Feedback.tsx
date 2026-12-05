import { CheckCircle2, TriangleAlert } from 'lucide-react'
import { type ReactNode } from 'react'

export type FeedbackTone = 'success' | 'error'
export type FeedbackValue = string | { message: string; tone?: FeedbackTone }

export function Feedback({
  value,
  tone,
}: {
  value?: FeedbackValue | null
  tone?: FeedbackTone
}) {
  if (!value) return null
  const message = typeof value === 'string' ? value : value.message
  if (!message) return null
  const resolvedTone: FeedbackTone =
    tone ?? (typeof value === 'string' ? 'error' : (value.tone ?? 'error'))

  return (
    <p role="status" className={'feedback' + (resolvedTone === 'success' ? ' ok' : '')}>
      {resolvedTone === 'success' ? (
        <CheckCircle2 size={15} style={{ flex: 'none' }} />
      ) : (
        <TriangleAlert size={15} style={{ flex: 'none' }} />
      )}
      <span>{message}</span>
    </p>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>
}
