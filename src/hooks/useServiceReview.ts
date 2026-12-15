import { useCallback, useEffect, useMemo, useState } from 'react'
import { liturgyRepository, type SavedLiturgy } from '../services/liturgyRepository'
import { serviceReviewRepository } from '../services/serviceReviewRepository'
import type { ServiceReview } from '../types/serviceReview'

interface Loaded {
  date: string
  review: ServiceReview | null
  /** The finalized liturgy for exactly this date (never another Sunday's). */
  liturgy: SavedLiturgy | null
  /** The latest review before this date, for reference. */
  previous: ServiceReview | null
}

/** Everything the Service Review page shows for one service date. */
export function useServiceReview(date: string) {
  const repo = useMemo(() => serviceReviewRepository(), [])
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const [review, liturgy, previous] = await Promise.all([repo.get(date), liturgyRepository.get(date), repo.previous(date)])
      setLoaded({ date, review, liturgy, previous })
      setError(null)
    } catch (e) {
      setError((e as Error).message || 'Could not load the service review.')
    }
  }, [date, repo])

  useEffect(() => {
    let live = true
    Promise.all([repo.get(date), liturgyRepository.get(date), repo.previous(date)])
      .then(([review, liturgy, previous]) => live && (setLoaded({ date, review, liturgy, previous }), setError(null)))
      .catch((e: Error) => live && setError(e.message || 'Could not load the service review.'))
    return () => {
      live = false
    }
  }, [date, repo])

  /** Saves and returns the stored review; throws ReviewConflictError or a network error. */
  const save = useCallback(
    async (review: ServiceReview, editor: string | null) => {
      const saved = await repo.save(review, editor)
      setLoaded((l) => (l && l.date === saved.serviceDate ? { ...l, review: saved } : l))
      return saved
    },
    [repo],
  )

  const current = loaded?.date === date ? loaded : null
  return {
    loading: !current && !error,
    error,
    review: current?.review ?? null,
    liturgy: current?.liturgy ?? null,
    previous: current?.previous ?? null,
    reload: load,
    save,
    repo,
  }
}
