import { useSyncExternalStore } from 'react'
import { LISTS } from '../config/assignments'
import { supabase } from '../lib/supabase'
import type { ListId } from '../types/liturgy'

/**
 * The Service Leader and Scripture / Creed Reader lists, managed in the Admin Console and read
 * from the database (volunteer_lov). Until they load, or if they can't, the lists that shipped
 * with the app are used, which are also what the database was first filled with. Other lists
 * (preacher, music, prayers) still come from src/config/assignments.ts.
 */
export type VolunteerRole = 'serviceLeader' | 'scriptureReader'
export interface Eligible {
  name: string
  /** Inclusive dates the person may be scheduled in this role; null means open. */
  from: string | null
  until: string | null
}
type Lists = Record<VolunteerRole, Eligible[]> & { source: 'default' | 'database' }

const fallback = (role: VolunteerRole): Eligible[] => LISTS[role].map((name) => ({ name, from: null, until: null }))
let state: Lists = { serviceLeader: fallback('serviceLeader'), scriptureReader: fallback('scriptureReader'), source: 'default' }
const listeners = new Set<() => void>()
const subscribe = (fn: () => void) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export const isVolunteerRole = (id: string): id is VolunteerRole => id === 'serviceLeader' || id === 'scriptureReader'

/** Names for a dropdown, in order. Dynamic for the two volunteer roles, fixed for the rest. */
export function optionsFor(list: ListId): readonly string[] {
  return isVolunteerRole(list) ? state[list].map((e) => e.name) : LISTS[list]
}

/** Everyone who may serve this role on this date (eligibility dates applied). */
export function eligibleOn(role: VolunteerRole, date: string): string[] {
  return state[role].filter((e) => (!e.from || e.from <= date) && (!e.until || date <= e.until)).map((e) => e.name)
}

export function useVolunteerLists(): Lists {
  return useSyncExternalStore(subscribe, () => state)
}

const valid = (x: unknown): x is Eligible[] =>
  Array.isArray(x) && x.every((e) => e && typeof e.name === 'string' && e.name.trim() && (e.from == null || typeof e.from === 'string') && (e.until == null || typeof e.until === 'string'))

export async function refreshVolunteerLists(): Promise<void> {
  if (!supabase) return
  const { data, error } = await supabase.rpc('volunteer_lov')
  if (error || !data || typeof data !== 'object') return // keep what we have
  const { serviceLeader, scriptureReader } = data as Record<string, unknown>
  if (!valid(serviceLeader) || !valid(scriptureReader)) return
  const same = (a: Eligible[], b: Eligible[]) => JSON.stringify(a) === JSON.stringify(b)
  if (state.source === 'database' && same(state.serviceLeader, serviceLeader) && same(state.scriptureReader, scriptureReader)) return
  state = {
    serviceLeader: serviceLeader.map((e) => ({ name: e.name, from: e.from ?? null, until: e.until ?? null })),
    scriptureReader: scriptureReader.map((e) => ({ name: e.name, from: e.from ?? null, until: e.until ?? null })),
    source: 'database',
  }
  listeners.forEach((fn) => fn())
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
  state = lists ? { ...state, ...lists, source: 'database' } : { serviceLeader: fallback('serviceLeader'), scriptureReader: fallback('scriptureReader'), source: 'default' }
  listeners.forEach((fn) => fn())
}
