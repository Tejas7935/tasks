import { ArrowLeft, ArrowRight, CheckCircle2, ShieldCheck, Sparkles, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useState } from 'react'
import type { TourStep } from './product-tour'

type RectBox = { top: number; left: number; width: number; height: number }

export function ProductTour({
  steps,
  onSkip,
  onComplete,
}: {
  steps: TourStep[]
  onSkip: () => void
  onComplete: () => void
}) {
  const [index, setIndex] = useState(0)
  const [targetRect, setTargetRect] = useState<RectBox | null>(null)
  const [viewport, setViewport] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 800,
  }))

  const safeIndex = Math.min(index, Math.max(0, steps.length - 1))
  const step = steps[safeIndex]

  useLayoutEffect(() => {
    function measure() {
      setViewport({ width: window.innerWidth, height: window.innerHeight })
      if (!step?.target) {
        setTargetRect(null)
        return
      }
      const el = document.querySelector<HTMLElement>(step.target)
      if (!el) {
        setTargetRect(null)
        return
      }
      const r = el.getBoundingClientRect()
      if (r.width === 0 || r.height === 0 || r.right < 0 || r.left > window.innerWidth) {
        setTargetRect(null)
        return
      }
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      const updated = el.getBoundingClientRect()
      setTargetRect({
        top: Math.max(4, updated.top - 4),
        left: Math.max(4, updated.left - 4),
        width: updated.width + 8,
        height: updated.height + 8,
      })
    }

    measure()
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    return () => {
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
    }
  }, [safeIndex, step?.target])

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onSkip()
      } else if (e.key === 'ArrowRight') {
        if (safeIndex >= steps.length - 1) onComplete()
        else setIndex(i => Math.min(steps.length - 1, i + 1))
      } else if (e.key === 'ArrowLeft') {
        setIndex(i => Math.max(0, i - 1))
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [safeIndex, steps.length, onSkip, onComplete])

  if (!step) return null

  const isLast = safeIndex === steps.length - 1
  const cardWidth = Math.min(390, viewport.width - 24)
  const margin = 16

  let cardStyle: React.CSSProperties = {
    width: cardWidth,
    top: '50%',
    left: '50%',
    transform: 'translate(-50%, -50%)',
  }

  if (targetRect && step.placement !== 'center') {
    const estHeight = 285
    const placement = step.placement ?? 'right'

    if (placement === 'right' && targetRect.left + targetRect.width + cardWidth + margin * 2 < viewport.width) {
      const top = Math.min(
        Math.max(margin, targetRect.top - 10),
        Math.max(margin, viewport.height - estHeight - margin),
      )
      cardStyle = {
        width: cardWidth,
        top,
        left: targetRect.left + targetRect.width + 14,
      }
    } else if (placement === 'left' && targetRect.left - cardWidth - margin * 2 > 0) {
      const top = Math.min(
        Math.max(margin, targetRect.top),
        Math.max(margin, viewport.height - estHeight - margin),
      )
      cardStyle = {
        width: cardWidth,
        top,
        left: targetRect.left - cardWidth - 14,
      }
    } else if (targetRect.top + targetRect.height + estHeight + margin < viewport.height) {
      const left = Math.min(
        Math.max(margin, targetRect.left + targetRect.width / 2 - cardWidth / 2),
        Math.max(margin, viewport.width - cardWidth - margin),
      )
      cardStyle = {
        width: cardWidth,
        top: targetRect.top + targetRect.height + 14,
        left,
      }
    } else if (targetRect.top - estHeight - margin > 0) {
      const left = Math.min(
        Math.max(margin, targetRect.left + targetRect.width / 2 - cardWidth / 2),
        Math.max(margin, viewport.width - cardWidth - margin),
      )
      cardStyle = {
        width: cardWidth,
        top: Math.max(margin, targetRect.top - estHeight - 14),
        left,
      }
    }
  }

  return (
    <div className="tour-root" role="dialog" aria-modal="true" aria-labelledby="tour-step-title">
      {!targetRect ? (
        <div className="tour-backdrop" onClick={onSkip} />
      ) : (
        <div
          className="tour-spotlight"
          style={{
            top: targetRect.top,
            left: targetRect.left,
            width: targetRect.width,
            height: targetRect.height,
          }}
        />
      )}

      <div className="tour-card" style={cardStyle}>
        <div className="tour-card-top">
          <div className="actions" style={{ gap: 6 }}>
            <span className="tour-step-count">
              <Sparkles size={12} />
              Step {safeIndex + 1} of {steps.length}
            </span>
            {step.badge && (
              <span className="pill" style={{ fontSize: 11, padding: '2px 8px', minHeight: 22 }}>
                <ShieldCheck size={11} />
                {step.badge}
              </span>
            )}
          </div>
          <button
            type="button"
            className="icon ghost"
            aria-label="Skip product tour"
            title="Skip tour"
            onClick={onSkip}
          >
            <X size={15} />
          </button>
        </div>

        <div className="stack" style={{ gap: 8 }}>
          <h2 id="tour-step-title" style={{ margin: 0, fontSize: 16 }}>
            {step.title}
          </h2>
          <p style={{ margin: 0, fontSize: 13, lineHeight: 1.55, color: 'var(--ink-2)' }}>
            {step.description}
          </p>

          {step.highlights && step.highlights.length > 0 && (
            <ul className="tour-highlights">
              {step.highlights.map(item => (
                <li key={item}>
                  <CheckCircle2 size={13} color="var(--accent)" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="tour-dots" aria-label="Tour progress">
          {steps.map((s, i) => (
            <button
              key={s.id}
              type="button"
              aria-label={`Go to step ${i + 1}: ${s.title}`}
              className={'tour-dot' + (i === safeIndex ? ' active' : i < safeIndex ? ' done' : '')}
              onClick={() => setIndex(i)}
            />
          ))}
        </div>

        <div className="tour-card-foot">
          <button type="button" className="ghost" onClick={onSkip}>
            Skip tour
          </button>
          <div className="actions" style={{ gap: 6 }}>
            {safeIndex > 0 && (
              <button type="button" onClick={() => setIndex(i => Math.max(0, i - 1))}>
                <ArrowLeft size={14} /> Back
              </button>
            )}
            <button
              type="button"
              className="primary"
              onClick={() => {
                if (isLast) onComplete()
                else setIndex(i => Math.min(steps.length - 1, i + 1))
              }}
            >
              {isLast ? 'Finish tour' : 'Next'}
              {!isLast && <ArrowRight size={14} />}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
