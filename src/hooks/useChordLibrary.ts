import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { groupSheets, indexSheets, type ChordFile, type ChordIndex } from '../../shared/chords'
import { fetchChordFiles } from '../services/chordLibrary'

const CACHE_KEY = 'worship:chord-library:v1'
/** Returning to the tab re-reads the folder at most this often. */
const FOCUS_GAP_MS = 60_000

export interface ChordLibrary {
  /** Null until the first listing (live or cached) is available. */
  index: ChordIndex | null
  /** live: read from Drive now. cached: Drive failed, showing the last good listing. */
  status: 'loading' | 'live' | 'cached' | 'error'
  /** When Drive was last read successfully. */
  listedAt: string | null
  error: string | null
  refreshing: boolean
  folderId: string | null
  refresh(fresh?: boolean): Promise<boolean>
  /** Adds or updates one file right away, e.g. after an upload. */
  put(file: ChordFile): void
}

type Cache = { files: ChordFile[]; listedAt: string; folderId: string }
function readCache(): Cache | null {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null')
    return c && Array.isArray(c.files) && typeof c.listedAt === 'string' ? c : null
  } catch {
    return null
  }
}

/**
 * The chord folder in Google Drive, read when Worship Planning opens, when the tab regains
 * focus, and on Sync. A failed read keeps the last good listing and says so, rather than
 * reporting every sheet as missing.
 */
export function useChordLibrary(): ChordLibrary {
  const [state, setState] = useState(() => {
    const cache = readCache()
    return {
      files: cache?.files ?? null,
      listedAt: cache?.listedAt ?? null,
      folderId: cache?.folderId ?? null,
      status: 'loading' as ChordLibrary['status'],
      error: null as string | null,
      refreshing: true,
    }
  })
  const run = useRef(0)
  const last = useRef(0)

  const refresh = useCallback(async (fresh = false) => {
    const id = ++run.current
    last.current = Date.now()
    setState((s) => ({ ...s, refreshing: true }))
    try {
      const { files, listedAt, folderId } = await fetchChordFiles(fresh)
      if (id !== run.current) return false
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify({ files, listedAt, folderId }))
      } catch {
        /* storage full: the live listing still shows */
      }
      setState({ files, listedAt, folderId, status: 'live', error: null, refreshing: false })
      return true
    } catch (error) {
      if (id !== run.current) return false
      setState((s) => ({
        ...s,
        status: s.files ? 'cached' : 'error',
        error: (error as Error).message,
        refreshing: false,
      }))
      return false
    }
  }, [])

  useEffect(() => {
    const runs = run
    const first = window.setTimeout(() => void refresh(), 0)
    const focus = () => {
      if (document.visibilityState === 'visible' && Date.now() - last.current > FOCUS_GAP_MS) void refresh()
    }
    window.addEventListener('focus', focus)
    document.addEventListener('visibilitychange', focus)
    return () => {
      window.clearTimeout(first)
      runs.current++
      window.removeEventListener('focus', focus)
      document.removeEventListener('visibilitychange', focus)
    }
  }, [refresh])

  const put = useCallback((file: ChordFile) => {
    setState((s) => ({ ...s, files: [...(s.files ?? []).filter((f) => f.id !== file.id), file] }))
  }, [])

  const index = useMemo(() => (state.files ? indexSheets(groupSheets(state.files)) : null), [state.files])
  return {
    index,
    status: state.status,
    listedAt: state.listedAt,
    error: state.error,
    refreshing: state.refreshing,
    folderId: state.folderId,
    refresh,
    put,
  }
}
