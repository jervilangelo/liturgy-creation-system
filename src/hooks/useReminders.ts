import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import type { Reminder, ReminderFields, ReminderPatch } from '../types/reminder'
import { todayIn } from '../utils/dateUtils'

export function useReminders(enabled: boolean) {
  const [today, setToday] = useState(() => todayIn())
  const [rows, setRows] = useState<Reminder[]>([])
  const [error, setError] = useState('')
  const request = useRef(0)
  const refresh = useCallback(async () => {
    if (!enabled || !supabase) return
    const token = ++request.current
    try {
      const all: Reminder[] = []
      for (let start = 0; ; start += 500) {
        const { data, error } = await supabase
          .from('reminders')
          .select('*')
          .order('id')
          .range(start, start + 499)
        if (token !== request.current) return
        if (error || !data) throw Error()
        all.push(...data)
        if (data.length < 500) break
      }
      setRows(all)
      setError('')
    } catch {
      if (token === request.current) setError('Unable to refresh reminders. Counts may be out of date.')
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
    const initial = setTimeout(update, 0)
    window.addEventListener('focus', update)
    window.addEventListener('online', update)
    const channel = db
      .channel('planning-reminders')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'reminders' }, () => void refresh())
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

  async function save(change: ReminderFields | ReminderPatch, id?: string) {
    if (!supabase) throw Error()
    const table = supabase.from('reminders')
    const op =
      'version' in change ? table.update(change).eq('id', id!).eq('version', change.version) : table.insert(change)
    const { data, error } = await op.select().maybeSingle()
    if (error || !data) {
      void refresh()
      return error && error.code !== '40001'
        ? 'Could not save. Check your connection and retry.'
        : 'Another editor changed this reminder. Cancel and reopen it to review their changes.'
    }
    request.current++
    setRows((rows) => [data, ...rows.filter((r) => r.id !== data.id)])
    void refresh()
  }
  return { today, rows, error, save, refresh }
}
