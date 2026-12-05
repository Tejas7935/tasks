import * as Popover from '@radix-ui/react-popover'
import { Check, ChevronDown, Search, X } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { Avatar } from '../common/Avatar'

export type SelectOption = {
  value: string
  label: string
  sublabel?: string
  color?: string
  avatarName?: string
}

export function SelectField({
  options,
  value,
  onChange,
  searchable = false,
  placeholder = 'Select…',
  searchPlaceholder = 'Search…',
  name,
  disabled = false,
  clearable = false,
  clearLabel = 'Clear',
  ariaLabel,
  variant = 'default',
  align = 'start',
  renderTrigger,
  className,
}: {
  options: SelectOption[]
  value: string
  onChange: (next: string) => void
  searchable?: boolean
  placeholder?: string
  searchPlaceholder?: string
  name?: string
  disabled?: boolean
  clearable?: boolean
  clearLabel?: string
  ariaLabel?: string
  variant?: 'default' | 'inline' | 'badge'
  align?: 'start' | 'end'
  renderTrigger?: ReactNode
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')

  const selected = useMemo(() => options.find(opt => opt.value === value), [options, value])
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!searchable || !q) return options
    return options.filter(
      opt => opt.label.toLowerCase().includes(q) || Boolean(opt.sublabel?.toLowerCase().includes(q)),
    )
  }, [options, query, searchable])

  function pick(next: string) {
    onChange(next)
    setOpen(false)
    setQuery('')
  }

  return (
    <>
      {name && <input type="hidden" name={name} value={value} />}
      <Popover.Root
        open={open}
        onOpenChange={next => {
          if (disabled) return
          setOpen(next)
          if (!next) setQuery('')
        }}
      >
        <Popover.Trigger asChild>
          {renderTrigger ? (
            <button
              type="button"
              className={'ui-badge-trigger ' + (className ?? '')}
              disabled={disabled}
              aria-label={ariaLabel ?? placeholder}
            >
              {renderTrigger}
            </button>
          ) : (
            <button
              type="button"
              className={`ui-select-trigger ${variant} ${className ?? ''}`}
              disabled={disabled}
              aria-label={ariaLabel ?? placeholder}
            >
              <span className="ui-select-value">
                {selected ? (
                  <>
                    {selected.avatarName && <Avatar name={selected.avatarName} size={20} />}
                    {selected.color && <span className="pill-dot" style={{ background: selected.color }} />}
                    <span className="ui-select-text">{selected.label}</span>
                  </>
                ) : (
                  <span className="ui-select-placeholder">{placeholder}</span>
                )}
              </span>
              {clearable && value && !disabled ? (
                <span
                  role="button"
                  tabIndex={0}
                  aria-label={clearLabel}
                  className="ui-select-clear"
                  onPointerDown={event => event.stopPropagation()}
                  onClick={event => {
                    event.stopPropagation()
                    event.preventDefault()
                    pick('')
                  }}
                  onKeyDown={event => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.stopPropagation()
                      event.preventDefault()
                      pick('')
                    }
                  }}
                >
                  <X size={12} />
                </span>
              ) : null}
              <ChevronDown size={13} className="ui-select-chevron" />
            </button>
          )}
        </Popover.Trigger>

        <Popover.Portal>
          <Popover.Content
            className="ui-popover-content"
            align={align}
            sideOffset={5}
            collisionPadding={12}
          >
            {searchable && (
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
            )}

            <div className="ui-popover-list" role="listbox" aria-label={ariaLabel ?? placeholder}>
              {clearable && value && (
                <button
                  type="button"
                  className="popover-option muted"
                  onClick={() => pick('')}
                >
                  <X size={13} />
                  <span>{clearLabel}</span>
                </button>
              )}
              {filtered.length === 0 && (
                <div className="ui-popover-empty">No matching options</div>
              )}
              {filtered.map(option => {
                const active = option.value === value
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="option"
                    aria-selected={active}
                    className={'popover-option' + (active ? ' active' : '')}
                    onClick={() => pick(option.value)}
                  >
                    {option.avatarName && <Avatar name={option.avatarName} size={20} />}
                    {option.color && <span className="pill-dot" style={{ background: option.color }} />}
                    <span className="grow" style={{ textAlign: 'left', minWidth: 0 }}>
                      <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {option.label}
                      </span>
                      {option.sublabel && <small>{option.sublabel}</small>}
                    </span>
                    {active && <Check size={14} />}
                  </button>
                )
              })}
            </div>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </>
  )
}
