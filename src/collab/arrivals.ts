/**
 * Planner arrivals for "Jervil has joined us." notifications, from Realtime presence.
 *
 * - Presence has one entry per browser tab; a planner is one logical person (by name, ignoring
 *   case), so a second tab is never an arrival.
 * - The first sync after every (re)connection is a silent baseline: people already online are
 *   never announced, and a reconnect never replays them.
 * - Someone who left less than a minute ago (a refresh, a brief network drop) is not announced
 *   again when they come back.
 * - A tab that was already present under another name is a profile switch, not an arrival.
 * - You are never announced to yourself (any tab with your name, or any of your own sessions).
 */
export interface PresenceEntry {
  session: string
  name: string
  me: boolean
}
export interface Planner {
  key: string
  name: string
  sessions: string[]
  me: boolean
}
export interface ArrivalTracker {
  baseline: boolean
  sessions: Set<string>
  present: Set<string>
  leftAt: Map<string, number>
}

export const GRACE_MS = 60_000
export const plannerKey = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase()

/** One entry per person, in a stable order: you first, then by name. */
export function logicalPlanners(entries: readonly PresenceEntry[]): Planner[] {
  const map = new Map<string, Planner>()
  for (const e of entries) {
    const key = plannerKey(e.name)
    const p = map.get(key)
    if (p) {
      p.sessions.push(e.session)
      p.me ||= e.me
    } else map.set(key, { key, name: e.name, sessions: [e.session], me: e.me })
  }
  return [...map.values()].sort((a, b) => Number(b.me) - Number(a.me) || a.name.localeCompare(b.name))
}

/** Visible avatars for the space available: up to three, plus an accurate "+N" for the rest. */
export function avatarSlots(count: number, slots: number): { shown: number; more: number } {
  const room = Math.max(1, slots)
  if (count <= Math.min(3, room)) return { shown: count, more: 0 }
  const shown = Math.max(0, Math.min(3, room - 1))
  return { shown, more: count - shown }
}

export const newTracker =(): ArrivalTracker => ({ baseline: false, sessions: new Set(), present: new Set(), leftAt: new Map() })

export function detectArrivals(tracker: ArrivalTracker, entries: readonly PresenceEntry[], myName: string | null, now: number): { tracker: ArrivalTracker; arrivals: Planner[] } {
  const planners = logicalPlanners(entries)
  const mine = myName ? plannerKey(myName) : null
  const present = new Set(planners.map((p) => p.key))
  const sessions = new Set(entries.map((e) => e.session))
  const leftAt = new Map(tracker.leftAt)
  for (const key of tracker.present) if (!present.has(key)) leftAt.set(key, now)
  for (const [key, at] of leftAt) if (now - at > GRACE_MS * 5) leftAt.delete(key)

  const arrivals = !tracker.baseline
    ? []
    : planners.filter((p) =>
        !tracker.present.has(p.key) &&
        !p.me && p.key !== mine &&
        p.sessions.some((s) => !tracker.sessions.has(s)) &&
        !(leftAt.has(p.key) && now - leftAt.get(p.key)! < GRACE_MS))
  for (const p of planners) if (present.has(p.key)) leftAt.delete(p.key)
  return { tracker: { baseline: true, sessions, present, leftAt }, arrivals }
}
