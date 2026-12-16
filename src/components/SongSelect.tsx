import { ChevronDown, ExternalLink, RefreshCw, Search, X } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { displaySongTitle, normalizeTitle, type Song } from '../../shared/songs'
import { sheetUrl } from '../config/songList'
import type { SongLibrary } from '../hooks/useSongLibrary'
import { formatServiceDate } from '../utils/dateUtils'

interface Props {
  id: string
  label: string
  hint?: string
  value: string
  invalid: boolean
  library: SongLibrary
  onChange: (value: string) => void
  onClear: () => void
  /** A small element at the right of the label row (e.g. who else is choosing). */
  action?: React.ReactNode
}

/** Search ignores case and punctuation: "holy, holy" finds "HOLY HOLY HOLY". */
const searchKey = (text: string) =>
  normalizeTitle(text)
    .replace(/[^\p{L}\p{N} ]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()

const lastSungText = (song: Song) => (song.lastSung ? `Last sung ${formatServiceDate(song.lastSung)}` : 'Not sung yet')

/** Searchable single-select over the live SongList. Free text is never accepted. */
export function SongSelect({ id, label, hint, value, invalid, library, onChange, onClear, action }: Props) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const listId = useId()
  const errorId = `${id}-error`

  const selected = value ? library.find(value) : undefined
  const unknown = !!value && !selected && library.status !== 'loading' && library.songs.length > 0

  const results = useMemo(() => {
    const q = searchKey(query)
    return q ? library.songs.filter((s) => searchKey(s.title).includes(q)) : library.songs
  }, [library.songs, query])

  const openList = () => {
    setQuery('')
    const index = library.songs.findIndex((s) => s.title === selected?.title)
    setActive(Math.max(0, index))
    setOpen(true)
    library.refresh() // pick up songs added since the last read
  }
  const close = (focusTrigger = true) => {
    setOpen(false)
    if (focusTrigger) triggerRef.current?.focus()
  }
  const choose = (song: Song) => {
    onChange(song.title)
    close()
  }

  useEffect(() => {
    if (!open) return
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) close(false)
    }
    document.addEventListener('pointerdown', onPointer)
    return () => document.removeEventListener('pointerdown', onPointer)
  }, [open])

  useEffect(() => {
    if (!open) return
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active, open])

  const onSearchKey = (e: React.KeyboardEvent) => {
    const last = results.length - 1
    if (e.key === 'ArrowDown') setActive((a) => Math.min(last, a + 1))
    else if (e.key === 'ArrowUp') setActive((a) => Math.max(0, a - 1))
    else if (e.key === 'Home') setActive(0)
    else if (e.key === 'End') setActive(last)
    else if (e.key === 'Enter' && results[active]) choose(results[active])
    else if (e.key === 'Escape') close()
    else if (e.key === 'Tab') close(false)
    else return
    e.preventDefault()
  }

  const linkClass =
    'inline-flex items-center gap-1 font-medium text-accent underline-offset-2 hover:text-ink hover:underline'

  return (
    <div ref={rootRef}>
      <div className="mb-1.5 flex min-h-5 items-center justify-between gap-2">
        <label htmlFor={id} className="flex items-baseline gap-2 text-sm font-medium">
          {label}
          {hint && <span className="text-xs font-normal text-faint">{hint}</span>}
        </label>
        {action}
      </div>

      <div className="relative">
        <button
          ref={triggerRef}
          id={id}
          type="button"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? errorId : undefined}
          onClick={() => (open ? close() : openList())}
          onKeyDown={(e) => {
            if (!open && (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault()
              openList()
            }
          }}
          className={
            'flex h-11 w-full items-center rounded-md border bg-surface pl-3 text-left text-[15px] transition-colors ' +
            'focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/25 sm:h-10 sm:text-sm ' +
            (value ? 'pr-16 ' : 'pr-9 ') +
            (invalid ? 'border-danger focus-visible:border-danger' : 'border-control hover:border-faint focus-visible:border-accent')
          }
        >
          <span className={`truncate ${value ? 'text-ink' : 'text-faint'}`}>{value ? displaySongTitle(value) : 'Select a song…'}</span>
        </button>
        <ChevronDown
          aria-hidden="true"
          className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-faint"
          strokeWidth={1.75}
        />
        {value && (
          <button
            type="button"
            onClick={onClear}
            aria-label={`Clear ${label}${hint ? ` (${hint})` : ''}`}
            title="Clear"
            className="absolute right-8 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded text-faint transition-colors hover:bg-raised hover:text-ink"
          >
            <X className="size-4" strokeWidth={1.75} />
          </button>
        )}

        {open && (
          <div className="popover absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-md border border-line bg-surface shadow-[0_10px_28px_rgba(0,0,0,0.12)]">
            <div className="relative border-b border-rule">
              <Search aria-hidden="true" className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" strokeWidth={1.75} />
              <input
                autoFocus
                type="text"
                role="combobox"
                aria-label={`Search songs for ${label}${hint ? ` (${hint})` : ''}`}
                aria-controls={listId}
                aria-expanded="true"
                aria-autocomplete="list"
                aria-activedescendant={results[active] ? `${listId}-${active}` : undefined}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value)
                  setActive(0)
                }}
                onKeyDown={onSearchKey}
                placeholder="Search by title"
                autoComplete="off"
                spellCheck={false}
                className="h-11 w-full bg-transparent pl-9 pr-9 text-[15px] placeholder:text-faint focus:outline-none sm:h-10 sm:text-sm"
              />
              {library.refreshing && (
                <RefreshCw aria-label="Refreshing SongList" className="absolute right-3 top-1/2 size-3.5 -translate-y-1/2 animate-spin text-faint" />
              )}
            </div>

            <ul ref={listRef} id={listId} role="listbox" aria-label={label} className="max-h-[min(18rem,40dvh)] overflow-y-auto py-1">
              {results.map((song, i) => (
                <li
                  key={song.title}
                  id={`${listId}-${i}`}
                  data-index={i}
                  role="option"
                  aria-selected={song.title === selected?.title}
                  onPointerDown={(e) => e.preventDefault()}
                  onClick={() => choose(song)}
                  onPointerMove={() => setActive(i)}
                  className={
                    'flex cursor-pointer items-baseline justify-between gap-3 px-3 py-2 text-sm ' +
                    (i === active ? 'bg-raised' : '') +
                    (song.title === selected?.title ? ' font-medium' : '')
                  }
                >
                  <span className="min-w-0">{displaySongTitle(song.title)}</span>
                  <span className="shrink-0 text-xs text-muted tabular-nums">
                    {song.lastSung ? formatServiceDate(song.lastSung) : '—'}
                  </span>
                </li>
              ))}
            </ul>

            {results.length === 0 && (
              <div className="px-3 pb-3 text-sm text-muted">
                {library.songs.length === 0 && library.status === 'loading' && <p className="pt-2">Loading songs…</p>}
                {library.songs.length === 0 && library.status === 'error' && (
                  <p className="pt-2">
                    Couldn't load the SongList.{' '}
                    <button type="button" className={linkClass} onClick={() => library.refresh({ force: true })}>
                      Try again
                    </button>
                  </p>
                )}
                {library.songs.length > 0 && <p className="pt-2">No song in the SongList matches “{query}”.</p>}
              </div>
            )}
          </div>
        )}
      </div>

      {selected && (
        <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted">
          <span className="tabular-nums">{lastSungText(selected)}</span>
          <SongLink url={selected.lyricsUrl} inSheet={selected.lyricsInSheet} label="Lyrics" className={linkClass} />
          <SongLink url={selected.chordsUrl} inSheet={selected.chordsInSheet} label="Chords" className={linkClass} />
        </p>
      )}
      {unknown && !invalid && (
        <p className="mt-1.5 text-[13px] text-notice-ink">Not in the current SongList. Choose the song again.</p>
      )}
      {invalid && (
        <p id={errorId} className="mt-1.5 text-[13px] text-danger">
          {value ? 'Not in the current SongList. Choose the song again.' : 'Choose a song.'}
        </p>
      )}
    </div>
  )
}

function SongLink({ url, inSheet, label, className }: { url: string | null; inSheet?: boolean; label: string; className: string }) {
  const href = url ?? (inSheet ? sheetUrl() : null)
  if (!href) return null
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className} title={url ? undefined : `${label} link is in the SongList sheet`}>
      {url ? label : `${label} in SongList`}
      <ExternalLink aria-hidden="true" className="size-3" strokeWidth={2} />
      <span className="sr-only">(opens in a new tab)</span>
    </a>
  )
}
