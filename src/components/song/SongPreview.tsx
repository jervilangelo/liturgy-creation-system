import { ChevronLeft, ChevronRight, ExternalLink, ListMusic, Loader2, Music2, Play, RotateCcw, Search, Star, StarOff } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { displaySongTitle, normalizeTitle, type Song } from '../../../shared/songs'
import { looksLikeUrl, youtubeId, type VideoResult } from '../../../shared/youtube'
import { freshRecording, removeRecording, saveRecording, searchYouTube, songKey, useRecordings, videoInfo, type YouTubeError } from '../../services/youtube'
import type { FieldValues, TemplateId } from '../../types/liturgy'
import { setlist, type SetlistItem } from '../../utils/setlist'
import { YouTubePlayer, type PlayerHandle, type PlayerProblem } from './YouTubePlayer'
import './songPreview.css'

const PROBLEM_TEXT: Record<PlayerProblem, string> = {
  unavailable: 'This video is private, removed or not available in this region.',
  not_embeddable: 'The owner of this video doesn’t allow it to be played inside other sites.',
  invalid: 'That isn’t a playable YouTube video.',
  load: 'The YouTube player could not be loaded. Check the connection and try again.',
  playback: 'YouTube couldn’t play this video here.',
}

/**
 * Song Preview: listen to the selected songs for this date without leaving the workspace. Read-only
 * toward the liturgy — playing or searching never selects songs, changes Last Sung, the SongList,
 * the Service Planning sheet, bulletins or completion. Only "Save as Preferred Recording" writes,
 * to the shared song_recordings list.
 */
export default function SongPreview({ templateId, values, date, songs, visible }: { templateId: TemplateId; values: FieldValues; date: string; songs: readonly Song[]; visible: boolean }) {
  // Shown as the form shows them (the SongList stores capitals); recordings are keyed by the raw title.
  const items = useMemo(() => setlist(templateId, values).map((i) => ({ ...i, title: displaySongTitle(i.title) })), [templateId, values])
  const { recordings } = useRecordings()
  const player = useRef<PlayerHandle>(null)
  const frame = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [view, setView] = useState<'setlist' | 'results'>('setlist')
  const [results, setResults] = useState<VideoResult[] | null>(null)
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState<YouTubeError | null>(null)
  const [current, setCurrent] = useState<{ slot: string | null; title: string | null; video: VideoResult } | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [problem, setProblem] = useState<PlayerProblem | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [searchedFor, setSearchedFor] = useState('')

  // Pause whenever the player can't be seen: another preview tab, the edit view on phones, another
  // module, a hidden browser tab. The video and position stay, ready to resume.
  useEffect(() => {
    if (!visible) player.current?.pause()
  }, [visible])
  useEffect(() => {
    const el = frame.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => !e.isIntersecting && player.current?.pause())
    io.observe(el)
    const hide = () => document.hidden && player.current?.pause()
    document.addEventListener('visibilitychange', hide)
    return () => {
      io.disconnect()
      document.removeEventListener('visibilitychange', hide)
    }
  }, [])
  // A new service date: stop, and start from that date's setlist.
  const firstDate = useRef(date)
  useEffect(() => {
    if (firstDate.current === date) return
    firstDate.current = date
    player.current?.stop()
    setCurrent(null)
    setSelected(null)
    setResults(null)
    setView('setlist')
  }, [date])

  const play = useCallback((video: VideoResult, item: { slot: string | null; title: string | null }, autoplay = true) => {
    setCurrent({ ...item, video })
    setProblem(null)
    setMessage(null)
    player.current?.show(video.id, autoplay)
  }, [])

  const runSearch = useCallback(async (q: string) => {
    const text = q.trim()
    if (!text) return
    setSearchError(null)
    const id = youtubeId(text)
    if (id) {
      // A link: no search needed. Check it, then play it.
      setBusy('link')
      try {
        const info = await videoInfo(id)
        play(info, { slot: selected, title: items.find((i) => i.slot === selected)?.title ?? null })
      } catch (e) {
        setSearchError(e as YouTubeError)
        // Without the check (offline), still try the player, which reports its own problems.
        if ((e as YouTubeError).code === 'network') play({ id, title: 'YouTube video', channel: '', thumbnail: null }, { slot: selected, title: null })
      } finally {
        setBusy(null)
      }
      return
    }
    if (looksLikeUrl(text)) {
      setSearchError(Object.assign(new Error('That link isn’t a YouTube video. Paste a youtube.com or youtu.be link, or type a song to search.'), { code: 'invalid' }))
      return
    }
    setSearchedFor(text)
    setView('results')
    setSearching(true)
    try {
      setResults(await searchYouTube(text))
    } catch (e) {
      setResults(null)
      setSearchError(e as YouTubeError)
    } finally {
      setSearching(false)
    }
  }, [items, play, selected])

  const byTitle = useMemo(() => new Map(songs.map((s) => [normalizeTitle(s.title), s])), [songs])
  const choose = useCallback(async (item: SetlistItem) => {
    setSelected(item.slot)
    const saved = recordings.get(songKey(item.title))
    if (saved) {
      const r = await freshRecording(saved)
      play({ id: r.videoId, title: r.videoTitle ?? item.title, channel: r.channel ?? '', thumbnail: null }, { slot: item.slot, title: item.title })
      return
    }
    // No preferred recording yet: search for it, and let the planner pick the right melody.
    const author = byTitle.get(normalizeTitle(item.title))?.author?.trim()
    const q = author && !/^(unknown|n\/a|-)$/i.test(author) ? `${item.title} ${author.split(/[,;&]/)[0].trim()}` : `${item.title} hymn`
    setQuery(q)
    void runSearch(q)
  }, [byTitle, play, recordings, runSearch])

  const index = items.findIndex((i) => i.slot === selected)
  const step = (n: number) => {
    const next = items[(index + n + items.length) % items.length]
    if (next) void choose(next)
  }
  const currentItem = current?.slot ? items.find((i) => i.slot === current.slot) : null
  const preferred = currentItem ? recordings.get(songKey(currentItem.title)) : undefined
  const isPreferred = !!preferred && preferred.videoId === current?.video.id

  const savePreferred = async () => {
    if (!currentItem || !current) return
    setBusy('save')
    try {
      await saveRecording(currentItem.title, current.video)
      setMessage(`Saved as the preferred recording for “${currentItem.title}”.`)
    } catch (e) {
      setMessage((e as Error).message)
    } finally {
      setBusy(null)
    }
  }
  const removePreferred = async () => {
    if (!currentItem) return
    setBusy('remove')
    try {
      await removeRecording(currentItem.title)
      setMessage(`Removed the preferred recording for “${currentItem.title}”.`)
    } catch (e) {
      setMessage((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="song-preview">
      <form className="sp-search" role="search" onSubmit={(e: FormEvent) => { e.preventDefault(); void runSearch(query) }}>
        <label className="sp-search-field">
          <Search size={16} aria-hidden="true" />
          <span className="sr-only">Search songs on YouTube, or paste a YouTube link</span>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search songs on YouTube..." maxLength={200} enterKeyHint="search" autoComplete="off" />
        </label>
        <button type="submit" className="sp-btn sp-btn-primary" disabled={!query.trim() || searching || busy === 'link'}>
          {searching || busy === 'link' ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : null}
          {youtubeId(query) ? 'Play' : 'Search'}
        </button>
      </form>
      {searchError && (
        <p role="alert" className="sp-alert">
          {searchError.message}
          {searchError.code !== 'invalid' && searchError.code !== 'not_configured' && searchError.code !== 'quota' && (
            <button type="button" className="sp-link" onClick={() => void runSearch(query)}>Retry</button>
          )}
        </p>
      )}

      <div ref={frame}>
        <YouTubePlayer ref={player} onProblem={setProblem} />
      </div>
      {problem && current && (
        <p role="alert" className="sp-alert">
          {PROBLEM_TEXT[problem]}
          <a className="sp-link" href={`https://www.youtube.com/watch?v=${current.video.id}`} target="_blank" rel="noreferrer">Open on YouTube</a>
          {currentItem && <button type="button" className="sp-link" onClick={() => { setQuery(`${currentItem.title} hymn`); void runSearch(`${currentItem.title} hymn`) }}>Find another recording</button>}
        </p>
      )}

      <section className="sp-now" aria-live="polite">
        {current ? (
          <>
            <div className="sp-now-text">
              {currentItem && <p className="sp-now-position">{currentItem.position}</p>}
              <p className="sp-now-title">{currentItem?.title ?? current.video.title}</p>
              <p className="sp-now-video" title={current.video.title}>{current.video.title}{current.video.channel ? ` · ${current.video.channel}` : ''}</p>
            </div>
            <div className="sp-now-actions">
              {currentItem && !isPreferred && (
                <button type="button" className="sp-btn" disabled={busy === 'save'} onClick={() => void savePreferred()}>
                  <Star size={14} aria-hidden="true" /> {preferred ? 'Replace Preferred' : 'Save as Preferred Recording'}
                </button>
              )}
              {currentItem && isPreferred && (
                <button type="button" className="sp-btn" disabled={busy === 'remove'} onClick={() => void removePreferred()}>
                  <StarOff size={14} aria-hidden="true" /> Remove Preferred
                </button>
              )}
              <a className="sp-btn" href={`https://www.youtube.com/watch?v=${current.video.id}`} target="_blank" rel="noreferrer" aria-label="Open on YouTube (new tab)">
                <ExternalLink size={14} aria-hidden="true" /> <span className="sp-hide-narrow">Open on YouTube</span>
              </a>
            </div>
          </>
        ) : (
          <p className="sp-muted">{items.length ? 'Choose a song below to listen, or search YouTube above.' : 'No songs are selected for this date yet. You can still search YouTube.'}</p>
        )}
        {message && <p className="sp-note" role="status">{message}</p>}
      </section>

      <div className="sp-bar">
        <div className="sp-steps">
          <button type="button" className="sp-btn sp-icon" aria-label="Previous song" disabled={items.length < 2 || index < 0} onClick={() => step(-1)}><ChevronLeft size={16} aria-hidden="true" /></button>
          <button type="button" className="sp-btn sp-icon" aria-label="Next song" disabled={!items.length} onClick={() => (index < 0 ? void choose(items[0]) : step(1))}><ChevronRight size={16} aria-hidden="true" /></button>
        </div>
        <div className="sp-segment" role="tablist" aria-label="Song lists">
          <button type="button" role="tab" aria-selected={view === 'setlist'} onClick={() => setView('setlist')}><ListMusic size={14} aria-hidden="true" /> Sunday Setlist</button>
          <button type="button" role="tab" aria-selected={view === 'results'} onClick={() => setView('results')}><Search size={14} aria-hidden="true" /> Search Results</button>
        </div>
      </div>

      {view === 'setlist' ? (
        items.length ? (
          <ol className="sp-list" aria-label="Sunday Setlist">
            {items.map((item) => {
              const pref = recordings.get(songKey(item.title))
              const on = selected === item.slot
              return (
                <li key={item.slot} className={on ? 'is-current' : undefined}>
                  <span className="sp-list-icon" aria-hidden="true">{on && current ? <Music2 size={15} /> : null}</span>
                  <div className="sp-list-text">
                    <p className="sp-list-title">{item.title}</p>
                    <p className="sp-list-meta">
                      {item.position}
                      {item.cpp && <span className="sp-tag">{item.cpp === 'new' ? 'New song' : 'Reintroduced'}</span>}
                      {pref && <span className="sp-tag is-preferred"><Star size={10} aria-hidden="true" /> Preferred recording</span>}
                    </p>
                  </div>
                  <button type="button" className="sp-btn" aria-label={`${pref ? 'Play' : 'Find a recording of'} ${item.title}`} onClick={() => void choose(item)}>
                    {pref ? <><Play size={14} aria-hidden="true" /><span className="sp-btn-label">Play</span></> : <><Search size={14} aria-hidden="true" /><span className="sp-btn-label">Find Recording</span></>}
                  </button>
                </li>
              )
            })}
          </ol>
        ) : (
          <p className="sp-empty">Songs chosen in this liturgy appear here in service order.</p>
        )
      ) : searching ? (
        <p className="sp-empty" role="status"><Loader2 size={15} className="animate-spin" aria-hidden="true" /> Finding song recordings…</p>
      ) : results ? (
        results.length ? (
          <ul className="sp-results" aria-label={`Results for ${searchedFor}`}>
            {results.map((r) => (
              <li key={r.id} className={current?.video.id === r.id ? 'is-current' : undefined}>
                <button type="button" onClick={() => play(r, { slot: selected, title: items.find((i) => i.slot === selected)?.title ?? null })} aria-label={`Play ${r.title} by ${r.channel}`}>
                  <span className="sp-thumb">{r.thumbnail ? <img src={r.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <Music2 size={18} aria-hidden="true" />}<Play size={14} className="sp-thumb-play" aria-hidden="true" /></span>
                  <span className="sp-result-text"><span className="sp-result-title">{r.title}</span><span className="sp-result-channel">{r.channel}</span></span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="sp-empty">No embeddable recordings found for “{searchedFor}”. Try other words, or paste a YouTube link.</p>
        )
      ) : (
        <p className="sp-empty">{searchError ? <><RotateCcw size={14} aria-hidden="true" /> Search again when ready.</> : 'Search results appear here. Searches only run when you ask.'}</p>
      )}
    </div>
  )
}
