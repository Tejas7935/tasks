import * as Popover from '@radix-ui/react-popover'
import { Check, ChevronDown, Plus, Search, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { type SelectOption } from './SelectField'

/**
 * Reusable searchable multi-select field built on Radix Popover matching SelectField styling.
 */
export function MultiSelectField({
  options,
  value,
  onChange,
  placeholder = 'Select…',
  searchPlaceholder = 'Search…',
  emptyLabel = 'No matching options',
  name,
  disabled = false,
  ariaLabel,
  align = 'start',
}: {
  options: SelectOption[]
  value: string[]
  onChange: (next: string[]) => void
  placeholder?: string
  searchPlaceholder?: string
  emptyLabel?: string
  name?: string
  disabled?: boolean
  ariaLabel?: string
  align?: 'start' | 'end'
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')

  const selectedOptions = useMemo(
    () => value.map(v => options.find(opt => opt.value === v)).filter((opt): opt is SelectOption => Boolean(opt)),
    [options, value],
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return options
    return options.filter(
      opt => opt.label.toLowerCase().includes(q) || Boolean(opt.sublabel?.toLowerCase().includes(q)),
    )
  }, [options, query])

  function toggle(optionValue: string) {
    if (value.includes(optionValue)) {
      onChange(value.filter(v => v !== optionValue))
    } else {
      onChange([...value, optionValue])
    }
  }

  return (
    <div className="ui-multi-field">
      {name && <input type="hidden" name={name} value={value.join(',')} />}
      <Popover.Root
        open={open}
        onOpenChange={next => {
          if (disabled) return
          setOpen(next)
          if (!next) setQuery('')
        }}
      >
        <Popover.Trigger asChild>
          <button
            type="button"
            className="ui-select-trigger ui-multi-trigger"
            disabled={disabled}
            aria-label={ariaLabel ?? placeholder}
          >
            <span className="ui-multi-values">
              {selectedOptions.length > 0 ? (
                selectedOptions.map(opt => (
                  <span key={opt.value} className="ui-multi-chip">
                    {opt.color && <span className="pill-dot" style={{ background: opt.color }} />}
                    <span>{opt.label}</span>
                    {!disabled && (
                      <span
                        role="button"
                        tabIndex={0}
                        aria-label={`Remove ${opt.label}`}
                        className="ui-multi-chip-remove"
                        onPointerDown={event => event.stopPropagation()}
                        onClick={event => {
                          event.stopPropagation()
                          event.preventDefault()
                          toggle(opt.value)
                        }}
                        onKeyDown={event => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.stopPropagation()
                            event.preventDefault()
                            toggle(opt.value)
                          }
                        }}
                      >
                        <X size={11} />
                      </span>
                    )}
                  </span>
                ))
              ) : (
                <span className="ui-select-placeholder">{placeholder}</span>
              )}
            </span>
            {selectedOptions.length > 0 ? (
              <Plus size={13} className="ui-select-chevron" />
            ) : (
              <ChevronDown size={13} className="ui-select-chevron" />
            )}
          </button>
        </Popover.Trigger>

        <Popover.Portal>
          <Popover.Content
            className="ui-popover-content"
            align={align}
            sideOffset={5}
            collisionPadding={12}
          >
            <div className="ui-popover-search">
              <Search size={13} />
              <input
                type="text"
                autoFocus
                value={query}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                onChange={event => setQuery(event.target.value)}
              />
              {query && (
                <button
                  type="button"
                  className="icon ghost"
                  style={{ width: 20, minWidth: 20, height: 20, minHeight: 20 }}
                  onClick={() => setQuery('')}
                >
                  <X size={11} />
                </button>
              )}
            </div>

            <div className="ui-popover-list" role="listbox" aria-multiselectable="true" aria-label={ariaLabel ?? placeholder}>
              {filtered.length === 0 && <div className="ui-popover-empty">{emptyLabel}</div>}
              {filtered.map(option => {
                const active = value.includes(option.value)
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="option"
                    aria-selected={active}
                    className={'popover-option' + (active ? ' active' : '')}
                    onClick={() => toggle(option.value)}
                  >
                    {option.color && <span className="pill-dot" style={{ background: option.color }} />}
                    <span className="ui-popover-option-copy">
                      <span>{option.label}</span>
                      {option.sublabel && <small>{option.sublabel}</small>}
                    </span>
                    {active && <Check size={13} className="ui-popover-check" />}
                  </button>
                )
              })}
            </div>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </div>
  )
}
