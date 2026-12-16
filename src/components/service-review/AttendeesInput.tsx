import { Plus, X } from 'lucide-react'
import { useId, useMemo, useState } from 'react'
import { EDITOR_NAMES } from '../../collab/identity'

/** Searchable multi-select of attendees: the planning team's names, plus any typed name. */
export function AttendeesInput({ value, onChange, invalid }: { value: string[]; onChange: (v: string[]) => void; invalid?: boolean }) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const listId = useId()
  const chosen = new Set(value.map((v) => v.toLowerCase()))
  const options = useMemo(() => {
    const q = query.trim().toLowerCase()
    const known = (EDITOR_NAMES as readonly string[]).filter((n) => !chosen.has(n.toLowerCase()) && n.toLowerCase().includes(q))
    const custom = q && !known.some((n) => n.toLowerCase() === q) && !chosen.has(q) ? [query.trim()] : []
    return [...known, ...custom]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, value])

  const add = (name: string) => {
    const n = name.trim().slice(0, 40)
    if (n && !chosen.has(n.toLowerCase())) onChange([...value, n])
    setQuery('')
    setActive(0)
  }

  return (
    <div className="relative">
      <div
        className={
          'flex min-h-11 flex-wrap items-center gap-1.5 rounded-md border bg-surface px-2 py-1.5 sm:min-h-10 ' +
          (invalid ? 'border-danger' : 'border-control focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/25')
        }
      >
        {value.map((name) => (
          <span key={name} className="inline-flex min-h-7 max-w-full wrap-anywhere items-center gap-1 rounded bg-raised pl-2 pr-1 text-[13px]">
            {name}
            <button
              type="button"
              onClick={() => onChange(value.filter((v) => v !== name))}
              aria-label={`Remove ${name}`}
              className="flex size-8 shrink-0 sm:size-6 items-center justify-center rounded text-faint hover:bg-control/40 hover:text-ink"
            >
              <X className="size-3.5" strokeWidth={2} />
            </button>
          </span>
        ))}
        <input
          id="review-attendees"
          role="combobox"
          aria-expanded={open && options.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && options[active] ? `${listId}-${active}` : undefined}
          value={query}
          placeholder={value.length ? 'Add another…' : 'Type or choose names'}
          onChange={(e) => {
            setQuery(e.target.value)
            setOpen(true)
            setActive(0)
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault()
              if (options[active]) add(options[active])
              else if (query.trim()) add(query)
            } else if (e.key === 'ArrowDown') {
              e.preventDefault()
              setActive((a) => Math.min(options.length - 1, a + 1))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setActive((a) => Math.max(0, a - 1))
            } else if (e.key === 'Backspace' && !query && value.length) onChange(value.slice(0, -1))
            else if (e.key === 'Escape') setOpen(false)
          }}
          className="h-7 min-w-32 flex-1 bg-transparent px-1 text-[15px] placeholder:text-faint focus:outline-none sm:text-sm"
        />
      </div>
      {open && options.length > 0 && (
        <ul
          id={listId}
          role="listbox"
          className="popover absolute inset-x-0 top-full z-20 mt-1 max-h-60 overflow-y-auto rounded-md border border-line bg-surface py-1 shadow-[0_10px_28px_rgba(0,0,0,0.12)]"
        >
          {options.map((o, i) => (
            <li
              key={o}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => add(o)}
              onPointerMove={() => setActive(i)}
              className={`flex cursor-pointer items-center gap-2 px-3 py-2 text-sm ${i === active ? 'bg-raised' : ''}`}
            >
              {!(EDITOR_NAMES as readonly string[]).includes(o) && <Plus aria-hidden="true" className="size-3.5 text-faint" strokeWidth={2} />}
              {(EDITOR_NAMES as readonly string[]).includes(o) ? o : `Add “${o}”`}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
