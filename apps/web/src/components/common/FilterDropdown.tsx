import * as Popover from '@radix-ui/react-popover'
import { Check, ChevronDown, Search, X } from 'lucide-react'
import { useMemo, useState } from 'react'

export type FilterOption = { value: string; label: string; color?: string }

export function FilterDropdown({
  label,
  options,
  selected,
  onChange,
  align = 'left',
}: {
  label: string
  options: FilterOption[]
  selected: string[]
  onChange: (next: string[]) => void
  align?: 'left' | 'right'
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? options.filter(opt => opt.label.toLowerCase().includes(q)) : options
  }, [options, query])

  function toggle(value: string) {
    if (selected.includes(value)) onChange(selected.filter(item => item !== value))
    else onChange([...selected, value])
  }

  return (
    <Popover.Root
      open={open}
      onOpenChange={next => {
        setOpen(next)
        if (!next) setQuery('')
      }}
    >
      <Popover.Trigger asChild>
        <button
          type="button"
          className={'filter-chip blue' + (selected.length ? ' active' : '')}
          aria-expanded={open}
        >
          <span>{label}</span>
          {selected.length > 0 && <span>({selected.length})</span>}
          <ChevronDown size={13} />
        </button>
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Content
          className="ui-popover-content"
          align={align === 'right' ? 'end' : 'start'}
          sideOffset={6}
          collisionPadding={12}
        >
          {options.length > 5 && (
            <div className="ui-popover-search">
              <Search size={13} />
              <input
                type="text"
                autoFocus
                value={query}
                placeholder={`Filter ${label.toLowerCase()}…`}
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

          <div className="ui-popover-list" role="listbox" aria-label={label}>
            {filtered.length === 0 && <div className="ui-popover-empty">No options</div>}
            {filtered.map(option => {
              const active = selected.includes(option.value)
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
                  <span className="grow" style={{ textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {option.label}
                  </span>
                  {active && <Check size={14} />}
                </button>
              )
            })}
          </div>

          {selected.length > 0 && (
            <div className="popover-clear">
              <button
                type="button"
                className="ghost"
                style={{ minHeight: 26, fontSize: 11.5 }}
                onClick={() => onChange([])}
              >
                Clear
              </button>
            </div>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
