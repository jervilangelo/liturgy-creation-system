import { useEffect, useSyncExternalStore } from 'react'
import { EDITOR_NAMES } from '../collab/identity'
import { supabase } from '../lib/supabase'

/**
 * Planner profiles: the "Who is planning?" identities, managed in the Admin Console. A profile is a
 * self-declared collaboration identity, never an account: it grants nothing. The list is cached on
 * the device (names and picture paths only, never pictures), refreshed on focus, every ten minutes
 * and at once when an administrator changes a profile. Pictures live in a private bucket and are
 * shown through short-lived signed URLs. Before the database has the profiles, the names that
 * shipped with the app are used.
 */
export interface PlannerProfile {
  id: string | null
  name: string
  avatarPath: string | null
  active: boolean
}
interface State {
  profiles: PlannerProfile[]
  urls: Record<string, string>
  source: 'default' | 'cached' | 'database'
}

const CACHE = 'eccm.planners.v1'
const fallback = (): PlannerProfile[] => EDITOR_NAMES.map((name) => ({ id: null, name, avatarPath: null, active: true }))
const key = (name: string) => name.trim().toLowerCase()

function initial(): State {
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE) ?? 'null') as PlannerProfile[] | null
    if (Array.isArray(cached) && cached.length && cached.every((p) => typeof p?.name === 'string')) return { profiles: cached, urls: {}, source: 'cached' }
  } catch {
    /* no cache */
  }
  return { profiles: fallback(), urls: {}, source: 'default' }
}

let state: State = initial()
const listeners = new Set<() => void>()
const set = (next: State) => {
  state = next
  listeners.forEach((fn) => fn())
}
const subscribe = (fn: () => void) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

let inflight: Promise<void> | null = null
export function refreshPlanners(): Promise<void> {
  if (!supabase) return Promise.resolve()
  inflight ??= (async () => {
    const { data, error } = await supabase!.from('planner_profiles').select('id, display_name, avatar_path, is_active').order('display_order')
    if (error || !data?.length) return // keep what we have (the table may not exist yet)
    const profiles: PlannerProfile[] = data.map((r) => ({ id: r.id as string, name: r.display_name as string, avatarPath: (r.avatar_path as string | null) ?? null, active: r.is_active as boolean }))
    try {
      localStorage.setItem(CACHE, JSON.stringify(profiles))
    } catch {
      /* memory only */
    }
    const paths = profiles.map((p) => p.avatarPath).filter((p): p is string => !!p)
    const urls: Record<string, string> = {}
    if (paths.length) {
      const { data: signed } = await supabase!.storage.from('planner-avatars').createSignedUrls(paths, 6 * 3600)
      for (const s of signed ?? []) if (s.path && s.signedUrl) urls[s.path] = s.signedUrl
    }
    set({ profiles, urls, source: 'database' })
  })().finally(() => {
    inflight = null
  })
  return inflight
}

let started = 0
let stop: (() => void) | null = null
/** Keeps the profiles current while any component that shows planners is mounted. */
function start() {
  if (started++ > 0 || !supabase) return
  void refreshPlanners()
  const onFocus = () => document.visibilityState === 'visible' && void refreshPlanners()
  const timer = window.setInterval(onFocus, 10 * 60_000)
  window.addEventListener('focus', onFocus)
  const channel = supabase
    .channel('planner-profiles')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'planner_profiles' }, () => void refreshPlanners())
    .subscribe()
  stop = () => {
    window.clearInterval(timer)
    window.removeEventListener('focus', onFocus)
    void supabase!.removeChannel(channel)
  }
}
function release() {
  if (--started === 0) {
    stop?.()
    stop = null
  }
}

export function usePlanners() {
  useEffect(() => {
    start()
    return release
  }, [])
  const s = useSyncExternalStore(subscribe, () => state)
  return {
    profiles: s.profiles,
    active: s.profiles.filter((p) => p.active),
    source: s.source,
    /** The profile for a planner name (case-insensitive), if there is one. */
    find: (name: string | null | undefined) => (name ? s.profiles.find((p) => key(p.name) === key(name)) ?? null : null),
    /** The picture for a planner name, if one is uploaded and signed. */
    picture: (name: string | null | undefined) => {
      const p = name ? s.profiles.find((x) => key(x.name) === key(name)) : null
      return p?.avatarPath ? s.urls[p.avatarPath] ?? null : null
    },
  }
}
