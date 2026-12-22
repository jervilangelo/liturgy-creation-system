import { eligibleOn, optionsFor } from '../services/volunteers'
import { TEMPLATES, templateFields } from '../config/templates'
import type { TemplateId } from '../types/liturgy'
import { addDays } from './dateUtils'

/**
 * Balanced rotation for Service Leader and Scripture / Creed Reader. Pure and deterministic:
 * the same history and declarations always give the same suggestion.
 *
 * Ranking of the members who may serve (in the role's list, available on the date, and not
 * holding the other covered role that day), first difference wins:
 *   1. Not serving the Sunday before or after in this role (relaxed only when no one else can).
 *   2. Lowest balance over the 12-week window: assignments minus fair share. Each finalized
 *      service's assignment is shared equally among the members available that day, so time
 *      away earns no share and a returning member is not owed a run of catch-up Sundays.
 *   3. Longest since last serving in this role (never served first).
 *   4. Fewest assignments in this role in the service's calendar year.
 *   5. List order, rotated by one place each week so no name is favoured by position.
 */
export const ROTATION_START = '2026-12-27'
export const ROLES = ['serviceLeader', 'scriptureReader'] as const
export type Role = (typeof ROLES)[number]
export const ROLE_LABEL: Record<Role, string> = { serviceLeader: 'Service Leader', scriptureReader: 'Scripture / Creed Reader' }
export const WINDOW_WEEKS = 12
const WEEK = 7 * 86_400_000
const EPSILON = 1e-9

/** A finalized liturgy: the latest saved version of one service date. */
export interface ServiceRecord {
  date: string
  templateId: TemplateId
  assignments: Partial<Record<string, string>>
}
/** A declared unavailability, inclusive of both dates. */
export interface Declaration {
  id: string
  member: string
  start: string
  end: string
  reason: string | null
  declaredBy: string | null
  updatedAt: string
}

export const rotationActive = (date: string) => date >= ROTATION_START
export const roleApplies = (role: Role, templateId: TemplateId) => templateFields(TEMPLATES[templateId]).includes(role)
/** Everyone who can be declared unavailable: both lists, each name once, in list order. */
export const rotationMembers = () => [...new Set([...optionsFor('serviceLeader'), ...optionsFor('scriptureReader')])]
export const isUnavailable = (member: string, date: string, declarations: readonly Declaration[]) =>
  declarations.some((d) => d.member === member && d.start <= date && date <= d.end)
const weeksBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / WEEK)

export interface Candidate {
  member: string
  available: boolean
  /** Already holds the other covered role on this date. */
  sameDay: boolean
  /** Serves this role the Sunday before or after. */
  consecutive: boolean
  /** Finalized assignments in the 12-week window. */
  recent: number
  /** The member's fair share of those services, given who was available each week. */
  share: number
  lastServed: string | null
  yearCount: number
  order: number
}

/** Services where this role was filled, excluding the date being planned (never counted twice). */
function served(history: readonly ServiceRecord[], role: Role, exclude?: string) {
  const byDate = new Map<string, ServiceRecord>()
  for (const s of history) if (s.date !== exclude && roleApplies(role, s.templateId) && s.assignments[role]) byDate.set(s.date, s)
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date))
}

const compare = (a: Candidate, b: Candidate) =>
  Number(a.consecutive) - Number(b.consecutive) ||
  (Math.abs(a.recent - a.share - (b.recent - b.share)) > EPSILON ? a.recent - a.share - (b.recent - b.share) : 0) ||
  (a.lastServed ?? '').localeCompare(b.lastServed ?? '') ||
  a.yearCount - b.yearCount ||
  a.order - b.order

/** Every member of the role's list, ranked; those who may serve come first. */
export function rankCandidates(
  role: Role,
  date: string,
  history: readonly ServiceRecord[],
  declarations: readonly Declaration[],
  otherRole?: string,
): Candidate[] {
  // The role's list as the Admin Console has it, limited to people eligible on this date.
  const list = eligibleOn(role, date)
  if (!list.length) return []
  const done = served(history, role, date)
  const from = addDays(date, -7 * WINDOW_WEEKS)
  const to = addDays(date, 7 * (WINDOW_WEEKS - 1))
  const inWindow = done.filter((s) => s.date > from && s.date <= to)
  const share = new Map<string, number>()
  for (const s of inWindow) {
    const present = eligibleOn(role, s.date).filter((m) => !isUnavailable(m, s.date, declarations))
    for (const m of present) share.set(m, (share.get(m) ?? 0) + 1 / present.length)
  }
  const shift = ((weeksBetween(ROTATION_START, date) % list.length) + list.length) % list.length
  const year = date.slice(0, 4)
  const near = new Set([addDays(date, -7), addDays(date, 7)])
  const candidates = list.map((member, i): Candidate => {
    const mine = done.filter((s) => s.assignments[role] === member)
    return {
      member,
      available: !isUnavailable(member, date, declarations),
      sameDay: !!otherRole && otherRole === member,
      consecutive: mine.some((s) => near.has(s.date)),
      recent: inWindow.filter((s) => s.assignments[role] === member).length,
      share: share.get(member) ?? 0,
      lastServed: mine.filter((s) => s.date < date).at(-1)?.date ?? null,
      yearCount: mine.filter((s) => s.date.startsWith(year)).length,
      order: (i - shift + list.length) % list.length,
    }
  })
  const eligible = (c: Candidate) => c.available && !c.sameDay
  return candidates.sort((a, b) => Number(eligible(b)) - Number(eligible(a)) || compare(a, b))
}

export interface Recommendation {
  role: Role
  status: 'inactive' | 'not-applicable' | 'none' | 'ok'
  member: string | null
  reasons: string[]
  /** Fewer finalized services than the balancing window: say so rather than overstate. */
  limitedHistory: boolean
  candidates: Candidate[]
}

const weeksAgo = (from: string, to: string) => {
  const n = weeksBetween(from, to)
  return n === 1 ? 'Last served the previous Sunday' : `Last served ${n} weeks ago`
}

export function recommend(
  role: Role,
  date: string,
  templateId: TemplateId,
  history: readonly ServiceRecord[],
  declarations: readonly Declaration[],
  otherRole?: string,
  exclude?: string,
): Recommendation {
  const base = { role, member: null, reasons: [], limitedHistory: false, candidates: [] }
  if (!rotationActive(date)) return { ...base, status: 'inactive' }
  if (!roleApplies(role, templateId)) return { ...base, status: 'not-applicable' }
  const candidates = rankCandidates(role, date, history, declarations, otherRole)
  const eligible = candidates.filter((c) => c.available && !c.sameDay && c.member !== exclude)
  const limitedHistory = served(history, role, date).filter((s) => s.date < date).length < WINDOW_WEEKS
  if (!eligible.length) return { ...base, status: 'none', limitedHistory, candidates }
  const [best, next] = eligible
  const reasons = ['Available on this date']
  reasons.push(best.consecutive ? 'Serves an adjacent Sunday; no one else is available' : 'No consecutive Sunday assignment')
  if (eligible.every((c) => best.recent <= c.recent)) reasons.push(`Fewest recent assignments (${best.recent} in ${WINDOW_WEEKS} weeks)`)
  else reasons.push('Below fair share for the available weeks')
  reasons.push(best.lastServed ? weeksAgo(best.lastServed, date) : 'No assignment in available records')
  if (next && compare(best, { ...next, order: best.order }) === 0) reasons.push('Balanced rotation priority')
  return { ...base, status: 'ok', member: best.member, reasons, limitedHistory, candidates }
}

/** Both roles together: the reader avoids whoever leads, chosen or suggested. */
export function recommendAll(
  date: string,
  templateId: TemplateId,
  history: readonly ServiceRecord[],
  declarations: readonly Declaration[],
  current: Partial<Record<Role, string>>,
) {
  const leader = recommend('serviceLeader', date, templateId, history, declarations, current.scriptureReader)
  const reader = recommend('scriptureReader', date, templateId, history, declarations, current.serviceLeader || leader.member || undefined)
  return { serviceLeader: leader, scriptureReader: reader }
}

/** The chosen member is declared unavailable for this date. */
export const hasConflict = (member: string | undefined, date: string, declarations: readonly Declaration[]) =>
  !!member && rotationActive(date) && isUnavailable(member, date, declarations)

export interface RotationRow {
  member: string
  count: number
  share: number
  lastServed: string | null
  upcoming: string | null
  available: boolean
  declarations: Declaration[]
}

/** Per member, over [from, today]: assignments against fair share, plus what is coming up. */
export function rotationStats(
  role: Role,
  history: readonly ServiceRecord[],
  declarations: readonly Declaration[],
  from: string,
  today: string,
  date: string,
): RotationRow[] {
  const done = served(history, role)
  const period = done.filter((s) => s.date >= from && s.date <= today)
  const share = new Map<string, number>()
  for (const s of period) {
    const present = eligibleOn(role, s.date).filter((m) => !isUnavailable(m, s.date, declarations))
    for (const m of present) share.set(m, (share.get(m) ?? 0) + 1 / present.length)
  }
  return optionsFor(role).map((member) => ({
    member,
    count: period.filter((s) => s.assignments[role] === member).length,
    share: share.get(member) ?? 0,
    lastServed: done.filter((s) => s.date <= today && s.assignments[role] === member).at(-1)?.date ?? null,
    upcoming: done.find((s) => s.date > today && s.assignments[role] === member)?.date ?? null,
    available: !isUnavailable(member, date, declarations),
    declarations: declarations.filter((d) => d.member === member && d.end >= today).sort((a, b) => a.start.localeCompare(b.start)),
  }))
}

/** Merges overlapping or adjacent ranges for one member, so declarations never duplicate. */
export function overlaps(declarations: readonly Declaration[], member: string, start: string, end: string, ignore?: string) {
  return declarations.filter((d) => d.id !== ignore && d.member === member && d.start <= addDays(end, 1) && addDays(start, -1) <= d.end)
}
