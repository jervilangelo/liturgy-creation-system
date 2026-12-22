import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { listCreed, type CreedRecord } from '../utils/creedRotation'

/**
 * The most recent finalized Creed Reading service before `date` (finalized liturgies only; drafts
 * never count). Read again whenever the selected date changes.
 */
export function useCreedHistory(date: string, enabled: boolean): { record: CreedRecord | null; loading: boolean; failed: boolean } {
  const [state, setState] = useState<{ key: string; record: CreedRecord | null; failed: boolean } | null>(null)
  useEffect(() => {
    if (!enabled || !supabase) return
    let live = true
    void supabase
      .from('liturgies')
      .select('service_date, assignments')
      .eq('template_id', 'creed')
      .lt('service_date', date)
      .order('service_date', { ascending: false })
      .limit(6)
      .then(({ data, error }) => {
        if (!live) return
        if (error) return setState({ key: date, record: null, failed: true })
        const row = (data ?? []).find((r) => listCreed((r.assignments as Record<string, string> | null)?.creed))
        setState({ key: date, record: row ? { date: row.service_date, creed: listCreed((row.assignments as Record<string, string>).creed)! } : null, failed: false })
      })
    return () => {
      live = false
    }
  }, [date, enabled])
  const current = state?.key === date ? state : null
  return { record: current?.record ?? null, loading: enabled && !!supabase && !current, failed: !!current?.failed }
}
