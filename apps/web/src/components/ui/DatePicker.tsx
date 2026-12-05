import * as Popover from '@radix-ui/react-popover'
import { format, isValid, parseISO } from 'date-fns'
import { Calendar as CalendarIcon, X } from 'lucide-react'
import { useState } from 'react'
import { DayPicker } from 'react-day-picker'
import 'react-day-picker/style.css'

export function DatePicker({
  value,
  onChange,
  name,
  placeholder = 'Pick date',
  disabled = false,
  variant = 'default',
  overdue = false,
  ariaLabel,
}: {
  value: string
  onChange: (next: string) => void
  name?: string
  placeholder?: string
  disabled?: boolean
  variant?: 'default' | 'inline'
  overdue?: boolean
  ariaLabel?: string
}) {
  const [open, setOpen] = useState(false)
  const parsed = value ? parseISO(value) : undefined
  const selected = parsed && isValid(parsed) ? parsed : undefined
  const label = selected ? format(selected, 'd MMM yyyy') : ''

  return (
    <>
      {name && <input type="hidden" name={name} value={value} />}
      <Popover.Root open={open} onOpenChange={next => { if (!disabled) setOpen(next) }}>
        <Popover.Trigger asChild>
          <button
            type="button"
            disabled={disabled}
            aria-label={ariaLabel ?? placeholder}
            className={`ui-select-trigger ${variant} ${overdue ? 'overdue' : ''}`}
          >
            <span className="ui-select-value">
              <CalendarIcon size={13} color={overdue ? 'var(--error)' : 'var(--ink-3)'} />
              {label ? (
                <span className="ui-select-text">{label}</span>
              ) : (
                <span className="ui-select-placeholder">{placeholder}</span>
              )}
            </span>
            {value && !disabled && (
              <span
                role="button"
                tabIndex={0}
                aria-label="Clear date"
                className="ui-select-clear"
                onPointerDown={event => event.stopPropagation()}
                onClick={event => {
                  event.stopPropagation()
                  event.preventDefault()
                  onChange('')
                }}
                onKeyDown={event => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.stopPropagation()
                    event.preventDefault()
                    onChange('')
                  }
                }}
              >
                <X size={12} />
              </span>
            )}
          </button>
        </Popover.Trigger>

        <Popover.Portal>
          <Popover.Content className="ui-popover-content ui-datepicker-popover" align="start" sideOffset={5} collisionPadding={12}>
            <DayPicker
              mode="single"
              selected={selected}
              defaultMonth={selected ?? new Date()}
              onSelect={day => {
                if (day) onChange(format(day, 'yyyy-MM-dd'))
                setOpen(false)
              }}
            />
            <div className="ui-datepicker-footer">
              <button
                type="button"
                className="ghost"
                style={{ minHeight: 26, fontSize: 11.5 }}
                onClick={() => {
                  onChange(format(new Date(), 'yyyy-MM-dd'))
                  setOpen(false)
                }}
              >
                Today
              </button>
              {value && (
                <button
                  type="button"
                  className="ghost"
                  style={{ minHeight: 26, fontSize: 11.5 }}
                  onClick={() => {
                    onChange('')
                    setOpen(false)
                  }}
                >
                  Clear
                </button>
              )}
            </div>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </>
  )
}
