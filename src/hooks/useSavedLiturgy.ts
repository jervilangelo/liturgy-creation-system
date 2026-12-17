import { useScheduleSync } from './useScheduleSync'
import { useCallback, useEffect, useState } from 'react'
import { syncLastSung } from '../services/lastSungSync'
import {
  LiturgyConflictError,
  liturgyRepository,
  type LiturgyRepository,
  type SavedLiturgy,
} from '../services/liturgyRepository'

/**
 * The saved liturgy for one service date, plus save and Last Sung sync.
 * Saves are checked against the version loaded on this device, so a change made on
 * another device in the meantime surfaces as a conflict instead of being overwritten.
 */
export function useSavedLiturgy(date: string, repository: LiturgyRepository = liturgyRepository) {
  // The record is only trusted for the date it was loaded for; while another date loads,
  // nothing is shown and saving waits, so a save never compares against the wrong date.
  const [loaded, setLoaded] = useState<{ date: string; record: SavedLiturgy | null } | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const record = loaded?.date === date ? loaded.record : null
  const { schedule, syncSchedule } = useScheduleSync(record)
  const loading = loaded?.date !== date
  const setRecord = useCallback(
    (next: SavedLiturgy | null | ((r: SavedLiturgy | null) => SavedLiturgy | null)) =>
      // Ignore late results for a date that is no longer shown.
      setLoaded((l) => (l?.date !== date ? l : { date, record: typeof next === 'function' ? next(l.record) : next })),
    [date],
  )
  const [syncing, setSyncing] = useState(false)

  const load = useCallback(async () => {
    try {
      const r = await repository.get(date)
      setRecord(r)
      setLoadError(null)
      return r
    } catch (e) {
      setLoadError((e as Error).message)
      return null
    }
  }, [date, repository, setRecord])

  useEffect(() => {
    let current = true
    repository
      .get(date)
      .then((r) => current && (setLoaded({ date, record: r }), setLoadError(null)))
      .catch((e: Error) => current && setLoadError(e.message))
    return () => {
      current = false
    }
  }, [date, repository])

  /** Pushes the record's songs to Google Sheets. The saved liturgy is kept whatever happens. */
  const sync = useCallback(
    async (saved: SavedLiturgy): Promise<SavedLiturgy> => {
      setSyncing(true)
      const attemptedAt = new Date().toISOString()
      let next: SavedLiturgy
      try {
        const result = await syncLastSung({ serviceDate: saved.date, songs: saved.sheetSongs })
        const problems = result.notFound.length + result.ambiguous.length
        next = {
          ...saved,
          sync: {
            status: problems ? 'attention' : 'synced',
            attemptedAt,
            syncedAt: attemptedAt,
            confirmedSongs: [...result.updated, ...result.unchanged],
            notFound: result.notFound,
            ambiguous: result.ambiguous,
          },
        }
      } catch (e) {
        next = { ...saved, sync: { ...saved.sync, status: 'pending', attemptedAt, message: (e as Error).message } }
      }
      try {
        next = await repository.updateSync(next)
      } catch {
        /* the sync outcome still shows here; the stored status updates on the next retry */
      }
      setRecord((r) => (r?.id === next.id ? next : r))
      setSyncing(false)
      return next
    },
    [repository, setRecord],
  )

  /**
   * Saves against `baseVersion` (the version this device loaded, or null for a new date).
   * Throws LiturgyConflictError, with the stored version loaded, if another device saved first.
   */
  const save = useCallback(
    async (draft: SavedLiturgy, baseVersion: number | null) => {
      try {
        const saved = await repository.save(draft, baseVersion)
        setRecord(saved)
        const outcome = saved.sync.status === 'synced' ? saved : sync(saved)
        void syncSchedule(saved)
        return outcome
      } catch (e) {
        if (e instanceof LiturgyConflictError) setRecord(e.current)
        throw e
      }
    },
    [repository, sync, setRecord, syncSchedule],
  )

  const retrySync = useCallback(() => (record ? sync(record) : Promise.resolve(null)), [record, sync])

  return { schedule, retrySchedule: () => record && void syncSchedule(record), record, loading, loadError, syncing, save, retrySync, reload: load }
}
