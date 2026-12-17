import { useCallback, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { getAccessToken } from '../services/auth'
import type { SavedLiturgy } from '../services/liturgyRepository'

type Result = { version: number; status: 'pending' | 'success' | 'failed'; detail?: string }
const key = (date: string) => 'eccm.schedule.retry.' + date

function pending(date: string) {
  try {
    return !!localStorage.getItem(key(date))
  } catch {
    return false
  }
}

export function useScheduleSync(record: SavedLiturgy | null) {
  const [results, setResults] = useState<Record<string, Result>>({})
  const attempts = useRef(new Map<string, string>())
  const syncSchedule = useCallback(async ({ date, version }: SavedLiturgy) => {
    if (!supabase) return
    const attempt = crypto.randomUUID()
    attempts.current.set(date, attempt)
    // Remember only an opaque retry marker. Loading a date never initiates a write.
    try {
      localStorage.setItem(key(date), attempt)
    } catch {
      /* session only */
    }
    setResults((prev) => ({ ...prev, [date]: { version, status: 'pending' } }))
    let result: Result = { version, status: 'failed' }
    try {
      const token = await getAccessToken()
      if (!token) throw new Error()
      const response = await fetch('/api/schedule', {
        method: 'POST',
        headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
        body: JSON.stringify({ serviceDate: date, version }),
        signal: AbortSignal.timeout(45000),
        keepalive: true,
      })
      const data = await response.json()
      if (response.ok && data.verified === true && data.version >= version) {
        result = { version, status: 'success' }
        try {
          if (localStorage.getItem(key(date)) === attempt) localStorage.removeItem(key(date))
        } catch {
          /* session only */
        }
      } else if (typeof data.error === 'string') {
        result.detail = data.error
      }
    } catch {
      /* Keep the retry available for unconfirmed writes. */
    }
    if (attempts.current.get(date) === attempt) {
      setResults((prev) => ({ ...prev, [date]: result }))
    }
  }, [])
  const date = record?.date
  const result = date ? results[date] : undefined
  const needsCheck = !!supabase && result?.version !== record?.version
  const retry = useMemo(() => needsCheck && date && pending(date), [date, needsCheck])
  const schedule =
    needsCheck
      ? retry
        ? { status: 'failed' as const, detail: undefined }
        : null
      : (result ?? null)
  return { syncSchedule, schedule }
}
