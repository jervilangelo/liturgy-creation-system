import { useCallback, useEffect, useState } from 'react'
import { foodFor, foodLabel, longDate, type Food, type FoodChoice, type MenuItem, type ScheduleRow } from '../../shared/kids'
import { supabase } from '../lib/supabase'

/* ── Display helpers ───────────────────────────────────────────────────────── */

export const entryName = (r: ScheduleRow) => (r.lesson !== null ? `Lesson ${r.lesson}` : r.label || r.title || 'Sunday entry')

export type Tone = 'upcoming' | 'past' | 'completed' | 'cancelled' | 'special' | 'break' | 'unscheduled' | 'review'
export interface StatusView {
  key: Tone
  label: string
}

/** What a row's status means today. A past class counts as completed only when someone recorded it. */
export function statusOf(r: ScheduleRow, today: string, completed: boolean): StatusView {
  if (r.kind === 'special') {
    if (r.status === 'cancelled') return { key: 'cancelled', label: 'No class' }
    if (r.status === 'break') return { key: 'break', label: 'Break' }
    return { key: 'special', label: r.status === 'open' ? 'No entry' : 'Special activity' }
  }
  if (!r.date) return { key: 'unscheduled', label: 'Unscheduled' }
  if (completed) return { key: 'completed', label: 'Completed' }
  if (r.date < today) return { key: 'past', label: 'Past · not confirmed' }
  return { key: 'upcoming', label: 'Upcoming' }
}

export const STATUS_FILTERS: { key: string; label: string; test: (t: Tone, r: ScheduleRow) => boolean }[] = [
  { key: 'all', label: 'All entries', test: () => true },
  { key: 'upcoming', label: 'Upcoming', test: (t) => t === 'upcoming' },
  { key: 'completed', label: 'Completed', test: (t) => t === 'completed' },
  { key: 'past', label: 'Past, not confirmed', test: (t) => t === 'past' },
  { key: 'cancelled', label: 'No class', test: (t) => t === 'cancelled' },
  { key: 'special', label: 'Special activities & breaks', test: (t) => t === 'special' || t === 'break' },
  { key: 'review', label: 'Needs a teacher', test: (t, r) => t === 'upcoming' && !r.teacher },
]

export function monthLabel(month: string) {
  return new Date(month + '-01T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', year: 'numeric' })
}
export function shortDate(iso: string) {
  return new Date(iso + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' })
}
export function weekdayDate(iso: string) {
  return new Date(iso + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
}
export function stepMonth(month: string, n: number) {
  const d = new Date(month + '-01T00:00:00Z')
  d.setUTCMonth(d.getUTCMonth() + n)
  return d.toISOString().slice(0, 7)
}
/** Sundays of a month, ISO dates. */
export function sundaysOf(month: string) {
  const out: string[] = []
  const d = new Date(month + '-01T00:00:00Z')
  while (d.getUTCDay() !== 0) d.setUTCDate(d.getUTCDate() + 1)
  while (d.toISOString().slice(0, 7) === month) {
    out.push(d.toISOString().slice(0, 10))
    d.setUTCDate(d.getUTCDate() + 7)
  }
  return out
}
export const when = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—'

export function foodText(f: Food) {
  if (f.food === null) return 'Choose food'
  if (f.source === 'none') return 'None'
  return foodLabel(f.food, f.drinks) || 'None'
}

/* ── App-only records in Supabase ──────────────────────────────────────────── */

export interface HistoryRow {
  id: string
  kind: string
  status: string
  summary: string
  reason: string | null
  assign_mode: string | null
  changes: unknown
  error: string | null
  undo_of: string | null
  created_by: string | null
  created_at: string
}
export interface Meta {
  completed: boolean
  notes: string | null
}

type FoodRow = { service_date: string; choice: string; menu_sunday: number | null; food: string | null; drinks: string | null; cost_centavos: number | null }
export function choiceOf(row: FoodRow): FoodChoice {
  if (row.choice === 'none') return { kind: 'none' }
  if (row.choice === 'custom') return { kind: 'custom', food: row.food ?? '', drinks: row.drinks ?? '', centavos: row.cost_centavos ?? 0 }
  return { kind: 'menu', sunday: row.menu_sunday ?? 1 }
}

async function fetchExtras() {
  if (!supabase) return null
  const [f, m, h] = await Promise.all([
    supabase.from('kids_ministry_food').select('service_date,choice,menu_sunday,food,drinks,cost_centavos'),
    supabase.from('kids_ministry_class_metadata').select('lesson,completed,notes'),
    supabase
      .from('kids_ministry_schedule_history')
      .select('id,kind,status,summary,reason,assign_mode,changes,error,undo_of,created_by,created_at')
      .order('created_at', { ascending: false })
      .limit(40),
  ])
  const error = f.error ?? m.error ?? h.error
  if (error) return { error: error.code === '42P01' || error.code === 'PGRST205' ? ('missing' as const) : ('failed' as const) }
  return {
    food: new Map(f.data!.map((r) => [r.service_date, choiceOf(r)])),
    meta: new Map(m.data!.map((r) => [r.lesson, { completed: r.completed, notes: r.notes }])),
    history: h.data as HistoryRow[],
  }
}

/** Food choices, lesson notes and completion, and the change history. Small tables, read whole. */
export function useExtras(enabled: boolean) {
  const [food, setFood] = useState<Map<string, FoodChoice>>(new Map())
  const [meta, setMeta] = useState<Map<number, Meta>>(new Map())
  const [history, setHistory] = useState<HistoryRow[]>([])
  const [state, setState] = useState<'loading' | 'ready' | 'failed' | 'missing'>(supabase ? 'loading' : 'ready')

  const apply = useCallback((r: Awaited<ReturnType<typeof fetchExtras>>) => {
    if (!r) return
    if ('error' in r) return setState(r.error!)
    setFood(r.food!)
    setMeta(r.meta!)
    setHistory(r.history!)
    setState('ready')
  }, [])
  const reload = useCallback(() => fetchExtras().then(apply), [apply])
  useEffect(() => {
    if (enabled) void fetchExtras().then(apply)
  }, [enabled, apply])

  const saveFood = useCallback(async (date: string, choice: FoodChoice | null) => {
    if (!supabase) throw new Error('Saving needs the database.')
    const { error } = choice
      ? await supabase.from('kids_ministry_food').upsert({
          service_date: date,
          choice: choice.kind,
          menu_sunday: choice.kind === 'menu' ? choice.sunday : null,
          food: choice.kind === 'custom' ? choice.food.trim() : null,
          drinks: choice.kind === 'custom' ? choice.drinks.trim() : null,
          cost_centavos: choice.kind === 'custom' ? choice.centavos : null,
          updated_at: new Date().toISOString(),
        })
      : await supabase.from('kids_ministry_food').delete().eq('service_date', date)
    if (error) throw new Error('The food choice could not be saved.')
    setFood((prev) => {
      const next = new Map(prev)
      if (choice) next.set(date, choice)
      else next.delete(date)
      return next
    })
  }, [])

  const saveMeta = useCallback(async (lesson: number, patch: Partial<Meta>) => {
    if (!supabase) throw new Error('Saving needs the database.')
    const current = { completed: false, notes: null, ...meta.get(lesson), ...patch }
    const { error } = await supabase.from('kids_ministry_class_metadata').upsert({
      lesson,
      completed: current.completed,
      completed_at: current.completed ? new Date().toISOString() : null,
      notes: current.notes?.trim() || null,
      updated_at: new Date().toISOString(),
    })
    if (error) throw new Error('The class details could not be saved.')
    setMeta((prev) => new Map(prev).set(lesson, current))
  }, [meta])

  return { food, meta, history, state, reload, saveFood, saveMeta }
}
export type Extras = ReturnType<typeof useExtras>

export const foodOf = (date: string, menu: MenuItem[], extras: Extras) => foodFor(date, menu, extras.food.get(date))

/** Only links that exist in the sheet: the lesson plan and the teacher's guide resources. */
export function lessonLinks(r: ScheduleRow) {
  return [...r.plan.map((l) => ({ link: l, prefix: 'Lesson plan' })), ...r.guide.map((l) => ({ link: l, prefix: "Teacher's guide" }))]
}

export const blockedNote = (blocked: { date: string; label: string }[]) =>
  blocked.length ? `Skipped: ${blocked.map((b) => `${longDate(b.date)} (${b.label})`).join('; ')}` : ''
