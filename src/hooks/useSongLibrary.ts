import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { normalizeTitle, type Song } from '../../shared/songs'
import { SONGLIST } from '../config/songList'
import { songSource, type SongSource } from '../services/songSource'

export type LibraryStatus = 'loading' | 'live' | 'cached' | 'error'

export interface SongLibrary {
  songs: Song[]
  status: LibraryStatus
  /** When the live sheet was last read successfully (ISO). */
  syncedAt: string | null
  error: string | null
  refreshing: boolean
  refresh(options?: { force?: boolean }): void
  find(title: string): Song | undefined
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
  const inFlight = useRef(false)
  const lastAttempt = useRef(0)

  const refresh = useCallback(
    async ({ force = false } = {}) => {
      if (inFlight.current) return
      if (!force && Date.now() - lastAttempt.current < MIN_GAP_MS) return
      inFlight.current = true
      lastAttempt.current = Date.now()
      setState((s) => ({ ...s, refreshing: true }))
      try {
        // Let the saved SongList take over if the initial network read stalls.
        const songs = await source.fetchSongs(AbortSignal.timeout(15_000))
        const syncedAt = new Date().toISOString()
        try {
          localStorage.setItem(CACHE_KEY, JSON.stringify({ songs, syncedAt }))
        } catch {
          /* cache is optional */
        }
        setState({ songs, syncedAt, status: 'live', error: null, refreshing: false })
      } catch (e) {
        const error = (e as Error).message || 'Could not reach Google Sheets.'
        setState((s) => ({ ...s, status: s.songs.length ? 'cached' : 'error', error, refreshing: false }))
      } finally {
        inFlight.current = false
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
      window.clearTimeout(initial)
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [refresh])

  const index = useMemo(() => new Map(state.songs.map((s) => [normalizeTitle(s.title), s])), [state.songs])
  const find = useCallback((title: string) => index.get(normalizeTitle(title)), [index])

  return { ...state, refresh: (o) => void refresh(o), find }
}
