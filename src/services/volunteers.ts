import { useSyncExternalStore } from 'react'
import { GUEST_PREACHER, LISTS } from '../config/assignments'
import { supabase } from '../lib/supabase'
import type { ListId } from '../types/liturgy'

/**
 * The person dropdowns (Service Leader, Scripture/Creed Reader, Preacher, Music Leader, Pastoral
 * Prayer, Communion Fencing, CPP Exhortation), managed in the Admin Console and read from the
 * database (volunteer_lov). The last lists read successfully are kept on this device, so a failed
 * refresh keeps them (marked stale) instead of going back to old defaults. Only before the first
 * successful read ever are the lists that shipped with the app used. "Guest Preacher (Custom)"
 * always stays last in Preacher. Creed stays fixed in src/config/assignments.ts.
 */
export const VOLUNTEER_LISTS = ['serviceLeader', 'scriptureReader', 'preacher', 'musicLead', 'pastoralPrayer', 'communionFencing', 'exhortation'] as const
export type VolunteerRole = (typeof VOLUNTEER_LISTS)[number]
export interface Eligible {
  name: string
  /** Inclusive dates the person may be scheduled in this role; null means open. */
  from: string | null
  until: string | null
}
type Lists = Record<VolunteerRole, Eligible[]> & { source: 'default' | 'cached' | 'database'; stale: boolean }

const CACHE = 'eccm.lists.v1'
const fallback = (role: VolunteerRole): Eligible[] => LISTS[role].filter((n) => n !== GUEST_PREACHER).map((name) => ({ name, from: null, until: null }))
const valid = (x: unknown): x is Eligible[] =>
  Array.isArray(x) && x.every((e) => e && typeof e.name === 'string' && e.name.trim() && (e.from == null || typeof e.from === 'string') && (e.until == null || typeof e.until === 'string'))
const parse = (data: unknown): Record<VolunteerRole, Eligible[]> | null => {
  if (!data || typeof data !== 'object') return null
  const out = {} as Record<VolunteerRole, Eligible[]>
  for (const role of VOLUNTEER_LISTS) {
    const list = (data as Record<string, unknown>)[role]
    // A list the server doesn't send yet keeps its shipped values.
    out[role] = list === undefined ? fallback(role) : valid(list) ? list.map((e) => ({ name: e.name, from: e.from ?? null, until: e.until ?? null })) : (null as never)
    if (!out[role]) return null
  }
  return out
}
function initial(): Lists {
  try {
    const cached = parse(JSON.parse(localStorage.getItem(CACHE) ?? 'null'))
    if (cached) return { ...cached, source: 'cached', stale: false }
  } catch {
    /* no cache */
  }
  return { ...(Object.fromEntries(VOLUNTEER_LISTS.map((r) => [r, fallback(r)])) as Record<VolunteerRole, Eligible[]>), source: 'default', stale: false }
}

let state: Lists = initial()
const listeners = new Set<() => void>()
const subscribe = (fn: () => void) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
const set = (next: Lists) => {
  state = next
  listeners.forEach((fn) => fn())
}

export const isVolunteerRole = (id: string): id is VolunteerRole => (VOLUNTEER_LISTS as readonly string[]).includes(id)

/** Names for a dropdown, in order. Dynamic for the person lists, fixed for the rest (Creed). */
export function optionsFor(list: ListId): readonly string[] {
  if (!isVolunteerRole(list)) return LISTS[list]
  const names = state[list].map((e) => e.name)
  return list === 'preacher' ? [...names.filter((n) => n !== GUEST_PREACHER), GUEST_PREACHER] : names
}

/** Everyone who may serve this role on this date (eligibility dates applied). */
export function eligibleOn(role: VolunteerRole, date: string): string[] {
  return state[role].filter((e) => (!e.from || e.from <= date) && (!e.until || date <= e.until)).map((e) => e.name)
}

export function useVolunteerLists(): Lists {
  return useSyncExternalStore(subscribe, () => state)
}

export async function refreshVolunteerLists(): Promise<void> {
  if (!supabase) return
  const { data, error } = await supabase.rpc('volunteer_lov')
  const lists = error ? null : parse(data)
  if (!lists) {
    // Keep what we have; say the lists may be out of date if they came from this device.
    if (!state.stale && state.source !== 'database') set({ ...state, stale: true })
    return
  }
  const same = state.source === 'database' && !state.stale && VOLUNTEER_LISTS.every((r) => JSON.stringify(state[r]) === JSON.stringify(lists[r]))
  if (same) return
  try {
    localStorage.setItem(CACHE, JSON.stringify(lists))
  } catch {
    /* storage blocked: memory only */
  }
  set({ ...lists, source: 'database', stale: false })
}

/** Loads the lists now, again when the window comes back into focus, and every five minutes. */
export function startVolunteerSync(): () => void {
  void refreshVolunteerLists()
  const onFocus = () => document.visibilityState === 'visible' && void refreshVolunteerLists()
  const timer = window.setInterval(onFocus, 5 * 60_000)
  window.addEventListener('focus', onFocus)
  document.addEventListener('visibilitychange', onFocus)
  return () => {
    window.clearInterval(timer)
    window.removeEventListener('focus', onFocus)
    document.removeEventListener('visibilitychange', onFocus)
  }
}

/** Test hook: replace the lists. */
export function setVolunteerListsForTests(lists: Partial<Record<VolunteerRole, Eligible[]>> | null) {
  set(lists ? { ...state, ...lists, source: 'database', stale: false } : { ...(Object.fromEntries(VOLUNTEER_LISTS.map((r) => [r, fallback(r)])) as Record<VolunteerRole, Eligible[]>), source: 'default', stale: false })
}
