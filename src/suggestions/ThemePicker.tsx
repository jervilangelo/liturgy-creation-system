import { Check, Plus, Search, X } from 'lucide-react'
import { useId, useMemo, useRef, useState } from 'react'
import { themeList, titleKey } from '../../shared/songSuggestions'

/**
 * Searchable multi-select over the SongList's own themes. A new theme can be added only when no
 * existing one matches regardless of capitals or spacing, so categories are not duplicated.
 */
export function ThemePicker({ value, options, onChange }: { value: string[]; options: readonly string[]; onChange: (v: string[]) => void }) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const listId = useId()
  const chosen = new Set(value.map(titleKey))
  const q = titleKey(query)
  const shown = useMemo(() => options.filter((o) => !q || titleKey(o).includes(q)).slice(0, 60), [options, q])
  const exact = options.find((o) => titleKey(o) === q)
  const toggle = (t: string) => onChange(chosen.has(titleKey(t)) ? value.filter((v) => titleKey(v) !== titleKey(t)) : themeList([...value, t]))
  return (
    // Closing waits a moment: the list collapsing mid-click would move the button being clicked.
    <div className="ss-themes" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) window.setTimeout(() => setOpen(false), 180) }}>
      {value.length > 0 && (
        <ul className="ss-chips" aria-label="Selected themes">
          {value.map((t) => (
            <li key={t}><span>{t}</span><button type="button" aria-label={`Remove ${t}`} onClick={() => toggle(t)}><X size={12} aria-hidden="true" /></button></li>
          ))}
        </ul>
      )}
      <div className="ss-theme-search">
        <Search size={14} aria-hidden="true" />
        <input ref={input} type="text" role="combobox" aria-expanded={open} aria-controls={listId} aria-label="Search themes" placeholder="Search themes"
          value={query} onFocus={() => setOpen(true)} onChange={(e) => { setQuery(e.target.value); setOpen(true) }}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false) }
            if (e.key === 'Enter') { e.preventDefault(); const pick = exact ?? shown[0]; if (pick) { toggle(pick); setQuery('') } }
          }} />
      </div>
      {open && (
        <ul id={listId} role="listbox" aria-multiselectable="true" className="ss-theme-list">
          {shown.map((o) => (
            <li key={o} role="option" aria-selected={chosen.has(titleKey(o))}>
              <button type="button" tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={() => toggle(o)}>
                <span>{o}</span>{chosen.has(titleKey(o)) && <Check size={14} aria-hidden="true" />}
              </button>
            </li>
          ))}
          {q && !exact && (
            <li role="option" aria-selected={false}>
              <button type="button" tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={() => { toggle(query); setQuery('') }}>
                <Plus size={14} aria-hidden="true" /><span>Add “{themeList([query])[0]}”</span>
              </button>
            </li>
          )}
          {!shown.length && !q && <li className="ss-muted">No themes in the SongList yet.</li>}
        </ul>
      )}
    </div>
  )
}
