import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import type { Reminder, ReminderFields, ReminderPatch } from '../types/reminder'
import { reminderError } from '../utils/reminderErrors'
import { todayIn } from '../utils/dateUtils'

export function useReminders(enabled: boolean) {
  const [today, setToday] = useState(() => todayIn())
  const [rows, setRows] = useState<Reminder[]>([])
  const [error, setError] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [loading, setLoading] = useState(true)
  const request = useRef(0)
  const refresh = useCallback(async () => {
    if (!enabled || !supabase) return
    setLoading(true)
    const token = ++request.current
    try {
      const all: Reminder[] = []
      for (let start = 0; ; start += 500) {
        const { data, error, status } = await supabase
          .from('reminders')
          .select('*')
          .order('id')
          .range(start, start + 499)
          .abortSignal(AbortSignal.timeout(15000))
        if (token !== request.current) return
        if (error || !data) {
          setError(reminderError('load', { code: error?.code, status }))
          return
        }
        all.push(...data)
        if (data.length < 500) break
      }
      setLoaded(true)
      setRows(all)
      setError('')
    } catch {
      if (token === request.current) setError(reminderError('load', { status: 0 }))
    } finally {
      if (token === request.current) setLoading(false)
    }
  }, [enabled])

  useEffect(() => {
    const db = supabase
    if (!db || !enabled) return
    const generation = request
    let timer: number
    const tick = () => {
      clearTimeout(timer)
      const date = todayIn()
      setToday(date)
      timer = window.setTimeout(tick, Math.max(100, Date.parse(date + 'T00:00:00+08:00') + 86400050 - Date.now()))
    }
    const update = () => {
      tick()
      void refresh()
    }
    let initial = setTimeout(update, 0)
    const queueRefresh = () => {
      clearTimeout(initial)
      initial = setTimeout(() => void refresh(), 120)
    }
    window.addEventListener('focus', update)
    window.addEventListener('online', update)
    const channel = db
      .channel('planning-reminders')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'reminders' }, queueRefresh)
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') void refresh()
      })
    return () => {
      generation.current++
      clearTimeout(initial)
      clearTimeout(timer)
      window.removeEventListener('focus', update)
      window.removeEventListener('online', update)
      void db.removeChannel(channel)
    }
  }, [enabled, refresh])

  async function save(change: (ReminderFields & { id: string }) | ReminderPatch, id?: string) {
    if (!supabase) throw Error()
    const table = supabase.from('reminders')
    const op =
      'version' in change ? table.update(change).eq('id', id!).eq('version', change.version) : table.insert(change)
    const result = await op.select().abortSignal(AbortSignal.timeout(15000)).maybeSingle()
    let data = result.data
    if (result.error?.code === '23505' && 'id' in change) {
      // A previous attempt may have committed before the connection dropped.
      const prior = await table.select().eq('id', change.id).abortSignal(AbortSignal.timeout(15000)).maybeSingle()
      if (prior.error) return reminderError('load', { code: prior.error.code, status: prior.status })
      if (
        !prior.data ||
        prior.data.title !== change.title ||
        prior.data.description !== change.description ||
        prior.data.created_by !== change.created_by ||
        prior.data.reminder_date !== change.reminder_date
      ) {
        void refresh()
        return 'A previous submission was already saved. Review the active list before editing it.'
      }
      data = prior.data
    }
    if (!data) {
      void refresh()
      return reminderError('save', { code: result.error?.code ?? '40001', status: result.status })
    }
    const saved = data
    request.current++
    setRows((rows) => [saved, ...rows.filter((r) => r.id !== saved.id)])
    void refresh()
  }
  return { today, rows, error, loaded, loading, save, refresh }
}
