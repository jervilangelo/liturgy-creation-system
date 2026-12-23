import { CalendarDays, CheckCircle2, ExternalLink, ListMusic, Loader2, Pencil, Play, Plus, RefreshCw, Search, Sparkles, TriangleAlert } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { displaySongTitle } from '../../shared/songs'
import { CPP_SLOTS, cppDates, titleKey, type CppSlot, type DisplayStatus, type Suggestion } from '../../shared/songSuggestions'
import { primaryButton, secondaryButton } from '../components/ActionButtons'
import { Header } from '../components/Header'
import { ModuleLoading } from '../components/ModuleLoading'
import { MODULE_COPY, useModuleEntry } from '../components/moduleEntry'
import { Toast } from '../components/Toast'
import { useEditorName } from '../collab/identity'
import { useSongLibrary } from '../hooks/useSongLibrary'
import { navigate } from '../lib/router'
import { fetchSuggestions, listedTitle, loadCpp, placeSong, registerFinalizedCpp, updateSuggestion, useCppChanges, type CppService, type Registration } from '../services/songSuggestions'
import { songKey, useRecordings } from '../services/youtube'
import { TEMPLATES } from '../config/templates'
import { formatServiceDate, todayIn } from '../utils/dateUtils'
import { displayStatus, history, isListed, recommendations, slotKind, summary, type Board, type HistoryEntry } from '../suggestions/model'
import { PreviewPanel, type PreviewItem } from '../suggestions/PreviewPanel'
import { SuggestDialog } from '../suggestions/SuggestDialog'
import '../suggestions/suggestions.css'

type Tab = 'queue' | 'schedule' | 'history'
const SLOT_LABEL: Record<CppSlot, string> = { cppSong1: 'Song 1', cppSong2: 'Song 2' }
const OPEN: DisplayStatus[] = ['Pending', 'Suggested', 'Scheduled', 'Deferred']
const monthLabel = (ym: string) => new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(ym + '-01T00:00:00Z'))
const shortDate = (iso: string) => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(iso + 'T00:00:00Z'))

/** A finalized new song's place in the official SongList: the registration record, else the SongList itself. */
function songListState(reg: Registration | null | undefined, title: string, songTitles: readonly string[]): { text: string; ok: boolean } | null {
  if (reg?.status === 'registered') return { text: 'Added to the SongList', ok: true }
  if (reg?.status === 'listed') return { text: 'Already in the SongList', ok: true }
  if (reg?.status === 'appending') return { text: 'Adding to the SongList…', ok: true }
  if (!songTitles.length) return null // the SongList hasn't loaded yet: say nothing rather than guess
  if (isListed(title, songTitles)) return { text: 'In the SongList', ok: true }
  return { text: reg?.status === 'failed' ? 'SongList update failed' : 'Not yet in the SongList', ok: false }
}

function StatusPill({ status }: { status: DisplayStatus }) {
  return <span className={'ss-pill is-' + status.toLowerCase()}>{status}</span>
}
function Kind({ kind }: { kind: 'new' | 'reintroduced' }) {
  return <span className={'ss-kind' + (kind === 'new' ? ' is-new' : '')}>{kind === 'new' ? 'New Song' : 'Reintroduced'}</span>
}

export default function SongSuggestionPage({ onSignOut }: { onSignOut: () => void }) {
  const library = useSongLibrary()
  const { recordings } = useRecordings()
  const { name: editorName } = useEditorName()
  const [today] = useState(() => todayIn())
  const dates = useMemo(() => cppDates(today, 4), [today])
  const [suggestions, setSuggestions] = useState<Suggestion[] | null>(null)
  const [sheetError, setSheetError] = useState<string | null>(null)
  const [syncing, setSyncing] = useState(true)
  const [cpp, setCpp] = useState<{ services: CppService[]; history: CppService[]; registrations: Registration[] } | null>(null)
  const [cppError, setCppError] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('queue')
  const [dialog, setDialog] = useState<{ editing: Suggestion | null } | null>(null)
  const [preview, setPreview] = useState<PreviewItem | null>(null)
  const [confirm, setConfirm] = useState<{ date: string; slot: CppSlot; title: string; mode: 'new' | ''; current: string } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'error' } | null>(null)
  const toastTimer = useRef<number | undefined>(undefined)
  const lastSheetRead = useRef(0)

  const say = (message: string, tone: 'success' | 'error' = 'success') => {
    setToast({ message, tone })
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), 3500)
  }
  const readSheet = useCallback(async () => {
    lastSheetRead.current = Date.now()
    setSyncing(true)
    try {
      const r = await fetchSuggestions()
      setSuggestions(r.suggestions)
      setSheetError(null)
    } catch (e) {
      setSheetError((e as Error).message)
    } finally {
      setSyncing(false)
    }
  }, [])
  const readCpp = useCallback(async () => {
    try {
      setCpp(await loadCpp(dates))
      setCppError(null)
    } catch (e) {
      setCppError((e as Error).message)
    }
  }, [dates])
  useEffect(() => {
    let live = true
    lastSheetRead.current = Date.now()
    fetchSuggestions().then(
      (r) => live && (setSuggestions(r.suggestions), setSheetError(null), setSyncing(false)),
      (e: Error) => live && (setSheetError(e.message), setSyncing(false)),
    )
    loadCpp(dates).then(
      (r) => live && (setCpp(r), setCppError(null)),
      (e: Error) => live && setCppError(e.message),
    )
    return () => {
      live = false
    }
  }, [dates])
  useCppChanges(() => void readCpp())
  // Changes made directly in Google Sheets appear when the page is looked at again (no polling).
  useEffect(() => {
    const back = () => {
      if (document.hidden) return
      if (Date.now() - lastSheetRead.current > 30_000) void readSheet()
      void readCpp()
    }
    document.addEventListener('visibilitychange', back)
    return () => document.removeEventListener('visibilitychange', back)
  }, [readSheet, readCpp])
  useEffect(() => () => window.clearTimeout(toastTimer.current), [])

  const ready = !!suggestions && !!cpp
  const failed = !ready && !!(sheetError || cppError)
  const entry = useModuleEntry(failed ? 'failed' : ready ? 'ready' : 'loading')
  const songTitles = useMemo(() => library.songs.map((s) => s.title), [library.songs])
  const themes = useMemo(() => [...new Set(library.songs.flatMap((s) => s.themes))].sort((a, b) => a.localeCompare(b, 'en')), [library.songs])
  const board: Board = useMemo(() => ({ services: cpp?.services ?? [], history: cpp?.history ?? [], registrations: cpp?.registrations ?? [], suggestions: suggestions ?? [], songTitles }), [cpp, suggestions, songTitles])
  const { target, picks, queue } = useMemo(() => recommendations(board), [board])
  const statuses = useMemo(() => new Map(board.suggestions.map((s) => [s, displayStatus(s, board, picks)])), [board, picks])
  const totals = useMemo(() => summary(board, statuses), [board, statuses])
  const suggestionFor = (title: string) => board.suggestions.find((s) => titleKey(s.title) === titleKey(title)) ?? null

  const previewFor = (title: string): PreviewItem | null => {
    const s = suggestionFor(title)
    const id = s?.videoId ?? recordings.get(songKey(listedTitle(title, library.songs) ?? title))?.videoId
    return id ? { key: title, title: displaySongTitle(title), videoId: id } : null
  }

  /** Puts a suggestion into a CPP slot of the shared draft (asks first if the slot is filled). */
  const placeSuggestion = async (date: string, slot: CppSlot, s: Suggestion, replace?: string) => {
    const listed = listedTitle(s.title, library.songs)
    const title = listed ?? s.title
    const mode = listed ? '' : 'new'
    setBusy(date + slot)
    const r = await placeSong(date, slot, title, mode, replace)
    setBusy(null)
    if (r.ok) {
      say(`${displaySongTitle(title)} is now ${SLOT_LABEL[slot]} for ${formatServiceDate(date)}.`)
      void readCpp()
    } else if (r.reason === 'occupied') setConfirm({ date, slot, title: s.title, mode, current: r.current })
    else say(r.message, 'error')
  }
  const placeBoth = async () => {
    if (!target) return
    for (const slot of CPP_SLOTS) {
      const s = picks[slot]
      if (s) await placeSuggestion(target.date, slot, s)
    }
  }
  const retry = async (service: CppService) => {
    setBusy('sync' + service.date)
    try {
      const values: Record<string, string> = { cppSong1: service.songs.cppSong1, cppSong2: service.songs.cppSong2, cppSong1Mode: service.modes.cppSong1, cppSong2Mode: service.modes.cppSong2 }
      const results = await registerFinalizedCpp(service.date, values, board.suggestions)
      const bad = results.filter((r) => r.status === 'failed' || r.status === 'pending')
      say(bad.length ? bad[0].detail ?? 'The SongList could not be updated. Try again shortly.' : 'SongList is up to date.', bad.length ? 'error' : 'success')
      void readSheet()
      void readCpp()
      library.refresh({ force: true })
    } catch (e) {
      say((e as Error).message, 'error')
    } finally {
      setBusy(null)
    }
  }
  const markIntroduced = async (s: Suggestion) => {
    setBusy('intro' + s.row)
    try {
      const saved = await updateSuggestion(s, { status: 'Introduced' })
      setSuggestions((list) => list?.map((x) => (x.row === s.row ? saved : x)) ?? null)
      say(`${displaySongTitle(s.title)} marked as introduced.`)
    } catch (e) {
      say((e as Error).message, 'error')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="workspace suggestions-page min-h-dvh" data-module={entry.attr}>
      <Header module="suggestions" onSignOut={onSignOut} />
      <ModuleLoading state={entry.state} title={MODULE_COPY.suggestions.title} detail={MODULE_COPY.suggestions.detail} error={sheetError ?? cppError ?? undefined}
        onRetry={() => { void readSheet(); void readCpp() }} />
      <main className="mx-auto w-full max-w-6xl px-4 py-5 sm:px-6 sm:py-6">
        <header className="ss-head">
          <div>
            <h2>Song Suggestion</h2>
            <p>Suggest songs for Congregational Prayer and Praise, every second Sunday.</p>
          </div>
          <button type="button" className={primaryButton + ' ss-suggest'} onClick={() => setDialog({ editing: null })}><Plus size={16} aria-hidden="true" /> Suggest a Song</button>
        </header>

        <dl className="ss-summary" aria-label="Summary">
          <div><dt>Pending</dt><dd>{totals.pending}</dd></div>
          <div><dt>Scheduled</dt><dd>{totals.scheduled}</dd></div>
          <div><dt>Finalized new songs</dt><dd>{totals.finalizedNew}</dd></div>
          <div><dt>Confirmed introductions</dt><dd>{totals.introduced}</dd></div>
          <div><dt>Reintroduced</dt><dd>{totals.reintroduced}</dd></div>
          <div><dt>Next CPP</dt><dd>{totals.next ? shortDate(totals.next) : '—'}</dd></div>
        </dl>

        {(sheetError || cppError) && ready && <p className="ss-banner" role="alert"><TriangleAlert size={15} aria-hidden="true" /> {sheetError ?? cppError} <button type="button" onClick={() => { void readSheet(); void readCpp() }}>Try Again</button></p>}

        <div className={'ss-layout' + (preview ? ' has-player' : '')}>
          <div className="ss-main">
            {cpp && (
              <section className="ss-cpp" aria-label="Upcoming Congregational Prayer and Praise">
                {(() => {
                  const next = board.services[0]
                  const cards = next && target && target.date !== next.date ? [next, target] : next ? [next] : []
                  return cards.map((service) => (
                    <CppCard key={service.date} service={service} isTarget={service.date === target?.date} picks={service.date === target?.date ? picks : {}} board={board} busy={busy}
                      onPreview={(t) => { const p = previewFor(t); if (p) setPreview(p); else say('No YouTube recording is linked to this song yet.', 'error') }}
                      onUse={(slot, s) => void placeSuggestion(service.date, slot, s)} onUseBoth={() => void placeBoth()} onRetry={() => void retry(service)}
                      onEdit={(s) => setDialog({ editing: s })} songs={library.songs} />
                  ))
                })()}
              </section>
            )}

            <div className="ss-tabs" role="tablist" aria-label="Song Suggestion views">
              {([['queue', 'Song Suggestions', 'Suggestions'], ['schedule', 'CPP Schedule', 'Schedule'], ['history', 'Introduction History', 'History']] as const).map(([id, label, short]) => (
                <button key={id} type="button" role="tab" id={'ss-tab-' + id} aria-selected={tab === id} aria-controls={'ss-panel-' + id} aria-label={label} onClick={() => setTab(id)}><span className="ss-long">{label}</span><span className="ss-short" aria-hidden="true">{short}</span></button>
              ))}
              <button type="button" className="ss-sync" onClick={() => { void readSheet(); void readCpp() }} disabled={syncing} aria-label="Refresh from Google Sheets">
                {syncing ? <Loader2 size={14} className="ss-spin" aria-hidden="true" /> : <RefreshCw size={14} aria-hidden="true" />}<span>{syncing ? 'Syncing…' : 'Refresh'}</span>
              </button>
            </div>

            <div role="tabpanel" id={'ss-panel-' + tab} aria-labelledby={'ss-tab-' + tab}>
              {tab === 'queue' && suggestions && (
                <SuggestionList suggestions={suggestions} statuses={statuses} songTitles={songTitles} target={target} busy={busy} queue={queue}
                  onPreview={(s) => s.videoId && setPreview({ key: s.id ?? String(s.row), title: s.title, videoId: s.videoId })}
                  onEdit={(s) => setDialog({ editing: s })} onUse={(slot, s) => target && void placeSuggestion(target.date, slot, s)} onSuggest={() => setDialog({ editing: null })} />
              )}
              {tab === 'schedule' && cpp && <Schedule services={board.services} target={target} picks={picks} />}
              {tab === 'history' && cpp && suggestions && <History entries={history(board)} songTitles={songTitles} today={today} busy={busy} onIntroduced={(s) => void markIntroduced(s)} onRetry={(date) => { const h = board.history.find((x) => x.date === date); if (h) void retry(h) }} />}
            </div>
          </div>
          {preview && <PreviewPanel item={preview} onClose={() => setPreview(null)} />}
        </div>
      </main>

      {dialog && (
        <SuggestDialog editing={dialog.editing} suggestions={board.suggestions} songTitles={songTitles} themes={themes} suggestedBy={editorName}
          onClose={() => setDialog(null)}
          onSaved={(s, created) => {
            setDialog(null)
            setSuggestions((list) => (created ? [...(list ?? []), s] : (list ?? []).map((x) => (x.row === s.row ? s : x))))
            say(created ? `${s.title} was suggested.` : 'Suggestion saved.')
          }} />
      )}
      {confirm && (
        <ConfirmReplace {...confirm} onCancel={() => setConfirm(null)} onConfirm={() => {
          const c = confirm
          setConfirm(null)
          const s = board.suggestions.find((x) => titleKey(x.title) === titleKey(c.title))
          if (s) void placeSuggestion(c.date, c.slot, s, c.current)
        }} />
      )}
      <Toast message={toast?.message ?? null} tone={toast?.tone} />
    </div>
  )
}

function CppCard({ service, isTarget, picks, board, busy, songs, onPreview, onUse, onUseBoth, onRetry, onEdit }: {
  service: CppService
  isTarget: boolean
  picks: Partial<Record<CppSlot, Suggestion>>
  board: Board
  busy: string | null
  songs: ReturnType<typeof useSongLibrary>['songs']
  onPreview: (title: string) => void
  onUse: (slot: CppSlot, s: Suggestion) => void
  onUseBoth: () => void
  onRetry: () => void
  onEdit: (s: Suggestion) => void
}) {
  const notCpp = service.templateId !== 'cpp'
  const regs = board.registrations.filter((r) => r.date === service.date)
  const needsSync = service.finalized && service.saved && CPP_SLOTS.some((slot) => service.songs[slot] && slotKind(service, slot) === 'new' && songListState(regs.find((r) => r.slot === slot && titleKey(r.title) === titleKey(service.songs[slot])), service.songs[slot], board.songTitles)?.ok === false)
  const state = notCpp ? 'Not a CPP Sunday' : service.finalized ? 'Finalized' : CPP_SLOTS.every((s) => service.songs[s]) ? 'Selected in draft' : CPP_SLOTS.some((s) => service.songs[s]) ? 'Partly selected' : Object.keys(picks).length ? 'Suggested' : 'Not selected'
  return (
    <article className={'ss-card' + (service.finalized ? ' is-final' : '')}>
      <header className="ss-card-head">
        <div>
          <p className="ss-eyebrow">{isTarget && service !== board.services[0] ? 'Next to plan · ' : ''}Upcoming Congregational Prayer and Praise</p>
          <h3>{formatServiceDate(service.date).replace(/^/, 'Sunday, ')}</h3>
        </div>
        <div className="ss-card-actions">
          <span className={'ss-state' + (service.finalized ? ' is-final' : '')}>{service.finalized && <CheckCircle2 size={14} aria-hidden="true" />}{state}</span>
          <button type="button" className={secondaryButton + ' ss-small'} onClick={() => navigate('planning', '?date=' + service.date)}><CalendarDays size={14} aria-hidden="true" /> Open in Liturgy Planning</button>
        </div>
      </header>
      {notCpp ? (
        <p className="ss-muted ss-pad">This Sunday uses the {TEMPLATES[service.templateId].name.replace(/^.*— /, '')} template in Liturgy Planning, so it has no CPP songs. Nothing is added to it.</p>
      ) : (
        <>
          <div className="ss-slots">
            {CPP_SLOTS.map((slot) => {
              const title = service.songs[slot]
              const pick = picks[slot]
              const s = title ? board.suggestions.find((x) => titleKey(x.title) === titleKey(title)) ?? null : pick ?? null
              const kind = title ? slotKind(service, slot) : pick ? (isListed(pick.title, board.songTitles) ? 'reintroduced' : 'new') : null
              const themes = s?.themes.length ? s.themes : title ? songs.find((x) => titleKey(x.title) === titleKey(title))?.themes ?? [] : []
              const reg = regs.find((r) => r.slot === slot)
              return (
                <div key={slot} className={'ss-slot' + (!title ? ' is-empty' : '')}>
                  <div className="ss-slot-top">
                    <span className="ss-slot-label">{SLOT_LABEL[slot]}</span>
                    {kind && <Kind kind={kind} />}
                  </div>
                  {title ? (
                    <>
                      <p className="ss-slot-title">{displaySongTitle(title)}</p>
                      <p className="ss-slot-status">{service.finalized ? 'Finalized' : 'Selected in the liturgy draft'}{s?.suggestedBy ? ` · suggested by ${s.suggestedBy}` : ''}</p>
                    </>
                  ) : pick ? (
                    <>
                      <p className="ss-slot-title is-suggested"><Sparkles size={14} aria-hidden="true" /> {pick.title}</p>
                      <p className="ss-slot-status">Suggested from the queue (oldest first). Not in the liturgy until you use it.</p>
                    </>
                  ) : (
                    <p className="ss-slot-status">No eligible suggestions. Suggest a song or choose one in Liturgy Planning.</p>
                  )}
                  {themes.length > 0 && <ul className="ss-tags">{themes.slice(0, 4).map((t) => <li key={t}>{t}</li>)}</ul>}
                  {kind === 'new' && !service.finalized && s && !s.themes.length && (
                    <p className="ss-remind"><span>Assign themes to this song to improve future SongList filtering.</span> <button type="button" onClick={() => onEdit(s)}>Assign Themes</button></p>
                  )}
                  {service.finalized && kind === 'new' && title && (() => {
                    const st = songListState(reg && titleKey(reg.title) === titleKey(title) ? reg : null, title, board.songTitles)
                    return st && <p className={'ss-reg ' + (st.ok ? 'is-registered' : 'is-failed')}>{st.text}</p>
                  })()}
                  {reg?.previousTitle && <p className="ss-reg is-failed">Corrected after registering “{displaySongTitle(reg.previousTitle)}”; it stays in the SongList. Check it there.</p>}
                  <div className="ss-slot-actions">
                    {(title || pick) && <button type="button" className="ss-link" onClick={() => onPreview(title || pick!.title)}><Play size={13} aria-hidden="true" /> Preview</button>}
                    {!title && pick && isTarget && (
                      <button type="button" className={secondaryButton + ' ss-small'} disabled={busy === service.date + slot} onClick={() => onUse(slot, pick)}>
                        {busy === service.date + slot ? <Loader2 size={13} className="ss-spin" aria-hidden="true" /> : null} Use Suggested Song
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
          {isTarget && picks.cppSong1 && picks.cppSong2 && !service.songs.cppSong1 && !service.songs.cppSong2 && (
            <div className="ss-card-foot"><button type="button" className={primaryButton + ' ss-small'} onClick={onUseBoth} disabled={!!busy}>Use Both Suggestions</button><span className="ss-muted">Adds them to the draft; nothing is finalized or saved.</span></div>
          )}
          {needsSync && (
            <div className="ss-card-foot is-warn"><TriangleAlert size={14} aria-hidden="true" /><span>A new song is not yet confirmed in the official SongList.</span><button type="button" className={secondaryButton + ' ss-small'} onClick={onRetry} disabled={busy === 'sync' + service.date}>{busy === 'sync' + service.date ? 'Syncing…' : 'Retry Sync'}</button></div>
          )}
        </>
      )}
    </article>
  )
}

function SuggestionList({ suggestions, statuses, songTitles, target, busy, queue, onPreview, onEdit, onUse, onSuggest }: {
  suggestions: Suggestion[]
  statuses: Map<Suggestion, DisplayStatus>
  songTitles: readonly string[]
  target: CppService | null
  busy: string | null
  queue: Suggestion[]
  onPreview: (s: Suggestion) => void
  onEdit: (s: Suggestion) => void
  onUse: (slot: CppSlot, s: Suggestion) => void
  onSuggest: () => void
}) {
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<'open' | 'all' | DisplayStatus>('open')
  const [theme, setTheme] = useState('')
  const [by, setBy] = useState('')
  const [month, setMonth] = useState('')
  const [kind, setKind] = useState<'' | 'new' | 'reintroduced'>('')
  const [sort, setSort] = useState<'oldest' | 'newest' | 'az'>('oldest')
  const themes = [...new Set(suggestions.flatMap((s) => s.themes))].sort()
  const people = [...new Set(suggestions.map((s) => s.suggestedBy).filter(Boolean))].sort()
  const months = [...new Set(suggestions.map((s) => s.suggestedAt?.slice(0, 7)).filter((m): m is string => !!m))].sort().reverse()
  const q = titleKey(query)
  const order = new Map(queue.map((s, i) => [s, i]))
  const shown = suggestions
    .filter((s) => {
      const st = statuses.get(s)!
      if (status === 'open' ? !OPEN.includes(st) : status !== 'all' && st !== status) return false
      if (q && !titleKey(`${s.title} ${s.author} ${s.suggestedBy} ${s.remarks}`).includes(q)) return false
      if (theme && !s.themes.includes(theme)) return false
      if (by && s.suggestedBy !== by) return false
      if (month && !s.suggestedAt?.startsWith(month)) return false
      if (kind && (isListed(s.title, songTitles) ? 'reintroduced' : 'new') !== kind) return false
      return true
    })
    .sort((a, b) => sort === 'az' ? a.title.localeCompare(b.title) : sort === 'newest' ? (b.suggestedAt ?? '').localeCompare(a.suggestedAt ?? '') || b.row - a.row : (order.get(a) ?? 1e6) - (order.get(b) ?? 1e6) || (a.suggestedAt ?? '').localeCompare(b.suggestedAt ?? '') || a.row - b.row)
  const filtering = !!(q || theme || by || month || kind || status !== 'open')
  return (
    <div className="ss-list-wrap">
      <div className="ss-filters">
        <label className="ss-search"><Search size={15} aria-hidden="true" /><input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search songs" aria-label="Search suggestions" /></label>
        <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
          <option value="open">Open</option><option value="all">All statuses</option>
          {(['Pending', 'Suggested', 'Scheduled', 'Finalized', 'Introduced', 'Deferred', 'Withdrawn'] as DisplayStatus[]).map((s) => <option key={s}>{s}</option>)}
        </select>
        <select aria-label="Theme" value={theme} onChange={(e) => setTheme(e.target.value)}><option value="">All themes</option>{themes.map((t) => <option key={t}>{t}</option>)}</select>
        <select aria-label="Suggested by" value={by} onChange={(e) => setBy(e.target.value)}><option value="">Anyone</option>{people.map((p) => <option key={p}>{p}</option>)}</select>
        <select aria-label="Date suggested" value={month} onChange={(e) => setMonth(e.target.value)}><option value="">Any date</option>{months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}</select>
        <select aria-label="Song type" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}><option value="">All types</option><option value="new">New Song</option><option value="reintroduced">Reintroduced</option></select>
        <select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}><option value="oldest">Oldest first</option><option value="newest">Newest first</option><option value="az">A to Z</option></select>
      </div>
      <p className="ss-count" aria-live="polite">{shown.length} {shown.length === 1 ? 'song' : 'songs'}</p>
      {shown.length ? (
        <ul className="ss-list">
          {shown.map((s) => {
            const st = statuses.get(s)!
            const listed = isListed(s.title, songTitles)
            const canUse = !!target && (st === 'Pending' || st === 'Suggested')
            const otherLink = !s.videoId ? s.links[0] : null
            return (
              <li key={s.id ?? 'r' + s.row} className="ss-row">
                <button type="button" className="ss-thumb" onClick={() => onPreview(s)} disabled={!s.videoId} aria-label={s.videoId ? `Preview ${s.title}` : `${s.title} has no YouTube link`}>
                  {s.videoId ? <><img src={`https://i.ytimg.com/vi/${s.videoId}/mqdefault.jpg`} alt="" loading="lazy" width={112} height={63} /><span className="ss-play"><Play size={14} aria-hidden="true" /></span></> : <ListMusic size={18} aria-hidden="true" />}
                </button>
                <div className="ss-row-body">
                  <div className="ss-row-title"><h4>{s.title}</h4><StatusPill status={st} /><Kind kind={listed ? 'reintroduced' : 'new'} /></div>
                  {s.author && <p className="ss-muted">{s.author}</p>}
                  {s.themes.length > 0 && <ul className="ss-tags">{s.themes.map((t) => <li key={t}>{t}</li>)}</ul>}
                  <p className="ss-meta">
                    {s.suggestedBy ? s.suggestedBy : 'Suggested before Song Suggestion'}
                    {s.suggestedAt ? ` · ${formatServiceDate(s.suggestedAt)}` : ''}
                    {s.schedule ? ` · CPP ${monthLabel(s.schedule)}` : ''}
                    {otherLink && <> · <a href={otherLink} target="_blank" rel="noopener noreferrer">Open link <ExternalLink size={11} aria-hidden="true" /></a></>}
                  </p>
                  {s.remarks && <p className="ss-remarks">{s.remarks}</p>}
                </div>
                <div className="ss-row-actions">
                  <button type="button" className="ss-icon" aria-label={`Edit ${s.title}`} title="Edit" onClick={() => onEdit(s)}><Pencil size={15} /></button>
                  {canUse && CPP_SLOTS.map((slot) => (
                    <button key={slot} type="button" className={secondaryButton + ' ss-small'} disabled={busy === target!.date + slot} onClick={() => onUse(slot, s)} title={`Use as ${SLOT_LABEL[slot]} for ${formatServiceDate(target!.date)}`}>
                      Use as {SLOT_LABEL[slot]}
                    </button>
                  ))}
                </div>
              </li>
            )
          })}
        </ul>
      ) : (
        <div className="ss-empty">
          {filtering ? <p>No suggestions match these filters.</p> : (
            <>
              <p>No pending song suggestions. Suggest a song for an upcoming Congregational Prayer and Praise service.</p>
              <button type="button" className={primaryButton + ' ss-small'} onClick={onSuggest}><Plus size={15} aria-hidden="true" /> Suggest a Song</button>
            </>
          )}
        </div>
      )}
      {target && <p className="ss-muted ss-foot-note">“Use as Song 1/2” places a song in the {formatServiceDate(target.date)} draft. A song already in the SongList goes in as Reintroduced; others as New Song.</p>}
    </div>
  )
}

function Schedule({ services, target, picks }: { services: CppService[]; target: CppService | null; picks: Partial<Record<CppSlot, Suggestion>> }) {
  return (
    <div className="ss-table-wrap">
      <table className="ss-table">
        <thead><tr><th scope="col">CPP Date</th><th scope="col">Song 1</th><th scope="col">Song 2</th><th scope="col">Status</th></tr></thead>
        <tbody>
          {services.map((s) => {
            const isTarget = s.date === target?.date
            const notCpp = s.templateId !== 'cpp'
            const status = notCpp ? 'Not a CPP Sunday' : s.finalized ? 'Finalized' : CPP_SLOTS.every((x) => s.songs[x]) ? 'Selected' : isTarget && Object.keys(picks).length ? 'Suggested' : CPP_SLOTS.some((x) => s.songs[x]) ? 'Partly selected' : 'Pending'
            return (
              <tr key={s.date}>
                <th scope="row">{formatServiceDate(s.date)}</th>
                {CPP_SLOTS.map((slot) => (
                  <td key={slot}>
                    {notCpp ? <span className="ss-muted">—</span>
                      : s.songs[slot] ? <><span>{displaySongTitle(s.songs[slot])}</span> <Kind kind={slotKind(s, slot)} /></>
                      : isTarget && picks[slot] ? <span className="ss-suggested"><Sparkles size={12} aria-hidden="true" /> {picks[slot]!.title} <em>(suggested)</em></span>
                      : <span className="ss-muted">Not selected</span>}
                  </td>
                ))}
                <td><span className={'ss-pill is-' + status.toLowerCase().replace(/\s+/g, '-')}>{status}</span></td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className="ss-muted ss-foot-note">Saved selections come from Liturgy Planning. Suggestions appear only for the next Sunday being planned and are not saved until someone uses them.</p>
    </div>
  )
}

function History({ entries, songTitles, today, busy, onIntroduced, onRetry }: { entries: HistoryEntry[]; songTitles: readonly string[]; today: string; busy: string | null; onIntroduced: (s: Suggestion) => void; onRetry: (date: string) => void }) {
  if (!entries.length) return <div className="ss-empty"><p>No CPP songs have been finalized yet.</p></div>
  return (
    <ol className="ss-history">
      {entries.map((e) => {
        const past = e.source === 'liturgy' ? e.date < today : e.date < today.slice(0, 7)
        const needsSync = e.songs.some((s) => s.kind === 'new' && songListState(s.registration, s.title, songTitles)?.ok === false)
        return (
          <li key={e.key} className="ss-history-item">
            <div className="ss-history-date">
              <strong>{e.source === 'liturgy' ? formatServiceDate(e.date) : monthLabel(e.date)}</strong>
              <span className="ss-muted">{e.source === 'liturgy' ? 'Finalized liturgy' : 'From the Proposed New Songs sheet'}</span>
            </div>
            <ul className="ss-history-songs">
              {e.songs.map((s, i) => {
                const st = s.suggestion?.status === 'Introduced' ? 'Introduced' : 'Finalized'
                return (
                  <li key={i}>
                    <div className="ss-row-title"><span>{displaySongTitle(s.title)}</span>{s.kind && <Kind kind={s.kind} />}<StatusPill status={st} /></div>
                    <p className="ss-meta">
                      {s.suggestion?.suggestedBy ? `Suggested by ${s.suggestion.suggestedBy}` : ''}
                      {s.suggestion?.themes.length ? `${s.suggestion.suggestedBy ? ' · ' : ''}${s.suggestion.themes.join(', ')}` : ''}
                      {s.kind === 'new' && (() => {
                        const st = songListState(s.registration, s.title, songTitles)
                        return st && <span className={'ss-reg ' + (st.ok ? 'is-registered' : 'is-failed')}>{' · ' + st.text}</span>
                      })()}
                    </p>
                    {past && e.source === 'liturgy' && s.suggestion && s.suggestion.status !== 'Introduced' && (
                      <button type="button" className="ss-link" disabled={busy === 'intro' + s.suggestion.row} onClick={() => onIntroduced(s.suggestion!)}>Confirm it was introduced</button>
                    )}
                  </li>
                )
              })}
            </ul>
            {e.source === 'liturgy' && needsSync && <button type="button" className={secondaryButton + ' ss-small'} onClick={() => onRetry(e.date)} disabled={busy === 'sync' + e.date}>Retry Sync</button>}
          </li>
        )
      })}
    </ol>
  )
}

function ConfirmReplace({ date, slot, title, current, onCancel, onConfirm }: { date: string; slot: CppSlot; title: string; current: string; onCancel: () => void; onConfirm: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog ref={ref} className="ss-dialog ss-confirm" aria-labelledby="ss-confirm-title" onCancel={(e) => { e.preventDefault(); onCancel() }}>
      <div className="ss-dialog-body">
        <h2 id="ss-confirm-title">Replace {SLOT_LABEL[slot]}?</h2>
        <p>{formatServiceDate(date)} already has <strong>{displaySongTitle(current)}</strong> as {SLOT_LABEL[slot]}. Replace it with <strong>{title}</strong>?</p>
      </div>
      <footer className="ss-dialog-foot">
        <button type="button" className={secondaryButton} onClick={onCancel} autoFocus>Keep Current Song</button>
        <button type="button" className={primaryButton} onClick={onConfirm}>Replace</button>
      </footer>
    </dialog>
  )
}

