import { Check, ChevronDown, ExternalLink, RefreshCw, Search, X } from 'lucide-react'
import { memo, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { SongLibrary } from '../hooks/useSongLibrary'
import { Bar, Skeleton } from './Skeleton'
import { initialFilters, matchingSongs, sorts, usageLabels, type PickerSong, type Usage } from '../utils/songPicker'

const dots: Record<Usage, string> = {
  red: 'bg-song-recent', softRed: 'bg-song-previous', yellow: 'bg-song-middle', green: 'bg-song-older',
  gray: 'bg-song-none', future: 'bg-song-recent', invalid: 'bg-song-none',
}
const control = 'h-11 min-w-0 rounded-md border border-control bg-surface px-2 text-sm hover:border-faint sm:h-10'
const action = 'min-h-10 rounded px-2 text-sm font-medium text-accent hover:bg-raised'

function Dot({ usage }: { usage: Usage }) {
  return <span aria-hidden="true" className={'inline-block size-2 shrink-0 rounded-full ' + dots[usage]} />
}

export function UsageLine({ song }: { song: PickerSong }) {
  const warning = song.usage === 'future' || song.usage === 'invalid'
  return (
    <span className={'flex items-center gap-2 text-[13px] font-normal ' + (warning ? 'text-danger' : 'text-muted')}>
      <Dot usage={song.usage} />
      {song.usage !== 'future' && song.usage !== 'invalid' && song.usage !== 'gray' && <span className="sr-only">{usageLabels[song.usage]}. </span>}
      {song.dateText}
    </span>
  )
}

export function SongLinks({ song }: { song: PickerSong }) {
  if (!song.links.length) return null
  return (
    <span className="flex flex-wrap gap-x-3">
      {song.links.map(({ label, url }) => (
        <a key={url} href={url} target="_blank" rel="noopener noreferrer" title={url}
          aria-label={label + ' · ' + song.display + ' (opens in a new tab)'}
          className="inline-flex min-h-10 items-center gap-1 text-[13px] font-medium text-accent underline-offset-2 hover:underline sm:min-h-8">
          {label}<ExternalLink aria-hidden="true" className="size-3" />
        </a>
      ))}
    </span>
  )
}

const SongRow = memo(function SongRow({ song, selected, choose }: {
  song: PickerSong
  selected: boolean
  choose: (value: string) => void
}) {
  return (
    <li className="flex flex-col px-4 py-2 hover:bg-ground focus-within:bg-ground sm:px-5">
      <button type="button" data-song aria-pressed={selected} onClick={() => choose(song.title)}
        className="flex flex-col gap-1 rounded py-1 text-left wrap-anywhere">
        <span className="flex items-center gap-2 text-[15px] font-semibold">
          {song.display}
          {selected && <Check className="size-4 text-accent" aria-label="Selected" />}
        </span>
        <span className="text-[13px] leading-5 text-muted">{song.themes.join(' · ')}</span>
        <UsageLine song={song} />
      </button>
      <SongLinks song={song} />
    </li>
  )
})

const shortUsage: Record<string, string> = {
  red: 'Within 2 months', softRed: 'Over 2–4 months', yellow: 'Over 4–5 months',
  green: 'Over 5 months', gray: 'No usage',
}
const shortSort: Record<string, string> = {
  'Last Sung: Oldest First': 'Oldest first',
  'Last Sung: Most Recent First': 'Most recent first',
}

function PickerSelect({ label, value, options, change, summary }: {
  label: string
  value: string
  options: Record<string, string>
  change: (value: string) => void
  summary: string
}) {
  return (
    <label className="min-w-0 text-xs text-muted">
      {label}
      <span className={control + ' relative mt-1 flex items-center justify-between gap-1 text-ink focus-within:outline-2 focus-within:outline-accent'}>
        <span aria-hidden="true" className="truncate">{summary}</span>
        <ChevronDown aria-hidden="true" className="size-4 shrink-0" />
        <select aria-label={label} value={value} onChange={(e) => change(e.target.value)}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0">
          {Object.entries(options).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
        </select>
      </span>
    </label>
  )
}

interface Props {
  label: string
  library: SongLibrary
  selected?: string
  choose: (title: string) => void
  close: () => void
}

export function SongPicker({ label, library, selected, choose, close }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const titleId = useId()
  const [filters, setFilters] = useState(initialFilters)
  const [themeOpen, setThemeOpen] = useState(false)
  const [term, setTerm] = useState('')
  const [legend, setLegend] = useState(false)
  const results = useMemo(() => matchingSongs(library.songs, filters), [library.songs, filters])
  const themes = useMemo(() => [...new Set(['Uncategorized', ...library.songs.flatMap((s) => s.themes)])]
    .sort((a, b) => a.localeCompare(b, 'en')), [library.songs])
  const themeQuery = term.trim().replace(/\s+/g, ' ').toLowerCase()
  const visibleThemes = themeOpen ? themes.filter((t) => t.toLowerCase().includes(themeQuery)) : []
  const update = (changes: Partial<typeof initialFilters>) => {
    setFilters((prev) => ({ ...prev, ...changes }))
    list.current?.scrollTo(0, 0)
  }

  useLayoutEffect(() => {
    const el = dialog.current!
    const anchor = el.parentElement!
    const place = () => {
      // The on-screen keyboard can shrink the visual viewport without changing dvh.
      const height = window.visualViewport?.height ?? innerHeight
      const top = window.visualViewport?.offsetTop ?? 0
      el.style.setProperty('--song-height', height + 'px')
      el.style.setProperty('--song-offset', top + 'px')
      el.classList.toggle('song-compact', height < 480)
      const rect = anchor.getBoundingClientRect()
      el.style.setProperty('--song-left', Math.max(16, Math.min(rect.left, innerWidth - el.offsetWidth - 16)) + 'px')
      el.style.setProperty('--song-top', Math.max(top + 16, Math.min(rect.bottom + 4, top + height - el.offsetHeight - 16)) + 'px')
    }
    el.showModal()
    place()
    if (matchMedia('(pointer: fine)').matches) search.current?.focus()
    list.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' })
    window.addEventListener('resize', place)
    window.visualViewport?.addEventListener('resize', place)
    window.visualViewport?.addEventListener('scroll', place)
    return () => {
      window.removeEventListener('resize', place)
      window.visualViewport?.removeEventListener('resize', place)
      window.visualViewport?.removeEventListener('scroll', place)
      el.close()
    }
  }, [])

  const showThemes = (open: boolean) => {
    setTerm('')
    setThemeOpen(open)
    setLegend(false)
    if (matchMedia('(pointer: fine)').matches) search.current?.focus()
  }

  return (
    <dialog ref={dialog} aria-labelledby={titleId} onCancel={(e) => {
      e.preventDefault()
      if (themeOpen) showThemes(false)
      else close()
    }} onClick={(e) => { if (e.target === e.currentTarget) close() }}
      className="song-picker fixed m-0 max-h-none max-w-none overflow-hidden bg-surface text-ink backdrop:bg-black/20 sm:rounded-lg sm:border sm:border-line sm:shadow-xl sm:backdrop:bg-black/10">
      <div className="flex h-full flex-col">
        <div className="shrink-0 space-y-2 border-b border-line px-4 pb-2 sm:px-5">
          <div className="flex items-center justify-between gap-2 pt-1">
            <h2 id={titleId} className="text-base font-semibold">{themeOpen ? 'Themes' : label}</h2>
            {themeOpen ? <button type="button" className={action} onClick={() => showThemes(false)}>Done</button> :
              <button type="button" autoFocus aria-label="Close song picker" onClick={close} className="-mr-2 grid size-11 place-items-center rounded-md hover:bg-raised">
                <X className="size-5" />
              </button>}
          </div>
          <div className="relative">
            <Search aria-hidden="true" className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" />
            <input ref={search} type="search" aria-label={themeOpen ? 'Search themes' : 'Search songs for ' + label}
              placeholder={themeOpen ? 'Search themes' : 'Search by title'} autoComplete="off" spellCheck={false}
              value={themeOpen ? term : filters.query}
              onChange={(e) => themeOpen ? setTerm(e.target.value) : update({ query: e.target.value })}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || themeOpen) return
                if (e.key === 'ArrowDown') { e.preventDefault(); list.current?.querySelector<HTMLButtonElement>('[data-song]')?.focus() }
                if (e.key === 'Enter' && results[0]) { e.preventDefault(); choose(results[0].title) }
              }}
              className="h-11 w-full rounded-md border border-control bg-surface pr-3 pl-9 text-base sm:h-10 sm:text-sm" />
          </div>
          {!themeOpen && (
            <div className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[1.15fr_1fr_1fr]">
              <button type="button" onClick={() => showThemes(true)} className={control + ' col-span-2 flex items-center justify-between gap-1 sm:col-span-1'}>
                <span className="truncate">{filters.themes.length ? filters.themes.length === 1 ? filters.themes[0] : filters.themes.length + ' themes' : 'All Themes'}</span>
                <ChevronDown aria-hidden="true" className="size-4" />
              </button>
              <PickerSelect label="Last Sung" value={filters.usage} options={{ '': 'All Songs', ...usageLabels }}
                change={(usage) => update({ usage })} summary={shortUsage[filters.usage] ?? 'All Songs'} />
              <PickerSelect label="Sort By" value={filters.sort} options={Object.fromEntries(sorts.map((s) => [s, s]))}
                change={(sort) => update({ sort })} summary={shortSort[filters.sort] ?? filters.sort} />
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-x-1 text-[13px] text-muted">
            <span role="status" className="flex items-center gap-1">
              {library.refreshing && <RefreshCw aria-label="Refreshing SongList" className="size-3 animate-spin" />}
              {results.length} {results.length === 1 ? 'song' : 'songs'}
            </span>
            {themeOpen ?
              <button className={action} type="button" onClick={() => update({ themes: [] })}>All Themes</button> :
              <button type="button" className={action} aria-expanded={legend} onClick={() => setLegend(!legend)}>Usage key</button>}
            <button type="button" className={action} onClick={() => { setTerm(''); update(initialFilters) }}>Clear filters</button>
          </div>
          {legend && <div className="grid grid-cols-2 gap-2 pb-2 text-xs text-muted">
            {Object.entries(usageLabels).map(([key, name]) => <span key={key} className="flex items-center gap-2"><Dot usage={key as Usage} />{name}</span>)}
          </div>}
        </div>
        {themeOpen ? (
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-1">
            {!visibleThemes.length && <p className="py-6 text-center text-sm text-muted">No matching themes.</p>}
            {visibleThemes.map((t) => (
              <label key={t} className="flex min-h-11 cursor-pointer items-center gap-3 rounded px-2 text-sm hover:bg-ground">
                <input type="checkbox" className="size-4 accent-accent" checked={filters.themes.includes(t)}
                  onChange={(e) => update({ themes: e.target.checked ? [...filters.themes, t] : filters.themes.filter((v) => v !== t) })} />
                {t}
              </label>
            ))}
          </div>
        ) : (
          <ul ref={list} aria-label="Matching songs" className="min-h-0 flex-1 divide-y divide-rule overflow-y-auto overscroll-contain"
            onKeyDown={(e) => {
              if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return
              const rows = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[data-song]'))
              const index = rows.indexOf(e.target as HTMLButtonElement)
              if (index < 0) return
              e.preventDefault()
              if (index === 0 && e.key === 'ArrowUp') search.current?.focus()
              else rows[e.key === 'Home' ? 0 : e.key === 'End' ? rows.length - 1 : index + (e.key === 'ArrowUp' ? -1 : 1)]?.focus()
            }}>
            {results.map((song, i) => <SongRow key={song.title + ':' + i} song={song} selected={song.title === selected} choose={choose} />)}
            {!results.length && library.status === 'loading' && (
              <li>
                <Skeleton label="Loading songs…" className="px-5 py-4">
                  {Array.from({ length: 5 }, (_, i) => (
                    <span key={i} className="skeleton-group skeleton-row">
                      <Bar w={`${58 - (i % 3) * 12}%`} />
                      <Bar w="72%" h={9} />
                      <Bar w="38%" h={9} />
                    </span>
                  ))}
                </Skeleton>
              </li>
            )}
            {!results.length && library.status !== 'loading' && <li className="px-5 py-8 text-center text-sm text-muted">
              {library.status === 'error' ?
                <button className={action} type="button" onClick={() => library.refresh({ force: true })}>Retry SongList</button> :
                'No matching songs. Try another title or clear the filters.'}
            </li>}
          </ul>
        )}
      </div>
    </dialog>
  )
}
