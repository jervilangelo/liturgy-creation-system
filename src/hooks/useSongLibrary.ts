import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { normalizeTitle, type Song } from '../../shared/songs'
import { addDays, todayIn } from '../utils/dateUtils'
import { prepareSong, type PickerSong } from '../utils/songPicker'
import { SONGLIST } from '../config/songList'
import { songSource, type SongSource } from '../services/songSource'

export type LibraryStatus = 'loading' | 'live' | 'cached' | 'error'

export interface SongLibrary {
  songs: PickerSong[]
  status: LibraryStatus
  /** When the live sheet was last read successfully (ISO). */
  syncedAt: string | null
  error: string | null
  refreshing: boolean
  refresh(options?: { force?: boolean }): void
  find(title: string): PickerSong | undefined
}

const CACHE_KEY = 'liturgy:songlist-cache:v1'
/** Opening several dropdowns in a row re-reads at most this often. */
const MIN_GAP_MS = 10_000

function readCache(): { songs: Song[]; syncedAt: string } | null {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null')
    return c && Array.isArray(c.songs) && typeof c.syncedAt === 'string' ? c : null
  } catch {
    return null
  }
}

/**
 * The live SongList: read on open, every five minutes while the tab is visible, and
 * whenever a song dropdown opens. The last good copy is kept as a labelled fallback.
 */
export function useSongLibrary(source: SongSource = songSource): SongLibrary {
  const [state, setState] = useState(() => {
    const cache = readCache()
    return {
      songs: cache?.songs ?? [],
      syncedAt: cache?.syncedAt ?? null,
      status: 'loading' as LibraryStatus,
      error: null as string | null,
      refreshing: true,
    }
  })
  const [today, setToday] = useState(() => todayIn())
  useEffect(() => {
    const tick = () => setToday(todayIn())
    const midnight = Date.parse(addDays(today, 1) + 'T00:00:00+08:00')
    const timer = window.setTimeout(tick, Math.max(0, midnight - Date.now()))
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [today])

  const inFlight = useRef<AbortController | null>(null)
  const lastAttempt = useRef(0)

  const refresh = useCallback(
    async ({ force = false } = {}) => {
      if (inFlight.current && !force) return
      if (!force && Date.now() - lastAttempt.current < MIN_GAP_MS) return
      // A verified save may finish while a read of the previous sheet is still pending.
      inFlight.current?.abort()
      const request = new AbortController()
      inFlight.current = request
      lastAttempt.current = Date.now()
      setState((s) => ({ ...s, refreshing: true }))
      // A timed-out read should fall back to the cache, unlike a superseded read.
      const timer = window.setTimeout(() => request.abort(), 15_000)
      try {
        const songs = await source.fetchSongs(request.signal)
        if (request.signal.aborted) return
        const syncedAt = new Date().toISOString()
        try {
          localStorage.setItem(CACHE_KEY, JSON.stringify({ songs, syncedAt }))
        } catch {
          /* cache is optional */
        }
        setState({ songs, syncedAt, status: 'live', error: null, refreshing: false })
      } catch (e) {
        if (inFlight.current !== request) return
        const error = (e as Error).message || 'Could not reach Google Sheets.'
        setState((s) => ({ ...s, status: s.songs.length ? 'cached' : 'error', error, refreshing: false }))
      } finally {
        window.clearTimeout(timer)
        if (inFlight.current === request) inFlight.current = null
      }
    },
    [source],
  )

  useEffect(() => {
    const initial = window.setTimeout(() => void refresh({ force: true }), 0)
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh({ force: true })
    }, SONGLIST.refreshIntervalMs)
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastAttempt.current > SONGLIST.refreshIntervalMs) {
        void refresh({ force: true })
      }
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      inFlight.current?.abort()
      inFlight.current = null
      window.clearTimeout(initial)
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [refresh])

  const songs = useMemo(() => state.songs.map((song) => prepareSong(song, today)), [state.songs, today])
  const index = useMemo(() => new Map(songs.map((s) => [normalizeTitle(s.title), s])), [songs])
  const find = useCallback((title: string) => index.get(normalizeTitle(title)), [index])

  return { ...state, songs, refresh: (o) => void refresh(o), find }
}
