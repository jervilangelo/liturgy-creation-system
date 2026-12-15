import { useCallback, useEffect, useState } from 'react'
import { localLiturgyRepository, type LiturgyRepository, type SavedLiturgy } from '../services/liturgyRepository'
import { syncLastSung } from '../services/lastSungSync'

/** The saved liturgy for one service date, plus save and Last Sung sync. */
export function useSavedLiturgy(date: string, repository: LiturgyRepository = localLiturgyRepository) {
  const [record, setRecord] = useState<SavedLiturgy | null>(null)
  const [syncing, setSyncing] = useState(false)

  useEffect(() => {
    let current = true
    repository.get(date).then((r) => current && setRecord(r))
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
      await repository.put(next)
      setRecord((r) => (r?.id === next.id ? next : r))
      setSyncing(false)
      return next
    },
    [repository],
  )

  const save = useCallback(
    async (record: SavedLiturgy) => {
      const saved = await repository.put(record)
      setRecord(saved)
      return saved.sync.status === 'synced' ? saved : sync(saved)
    },
    [repository, sync],
  )

  const retrySync = useCallback(() => (record ? sync(record) : Promise.resolve(null)), [record, sync])

  return { record, syncing, save, retrySync }
}
