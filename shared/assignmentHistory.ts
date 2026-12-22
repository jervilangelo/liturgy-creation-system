/**
 * Assignment history from the Service Planning workbook ("Revised" worksheet), and the statistics
 * the Admin Console shows. Pure: the server reads the sheet (read-only) and the browser computes.
 *
 * Verified layout (December 2026): service dates across row 2 from column D, Service Leader and
 * Scripture/Creed Reader in the rows whose column-B labels say so (rows 8 and 9), and "Cancelled"
 * in row 1 above a cancelled service. The Scripture Reader and the Creed Reader are one combined
 * role in the sheet, so they are counted as one: "Scripture/Creed Reader".
 */
import { isoToSerial, serialToIso } from './songs.js'

export const ADMIN_ROLES = ['scripture_reader', 'service_leader'] as const
export type AdminRole = (typeof ADMIN_ROLES)[number]
export const ROLE_NAME: Record<AdminRole, string> = { scripture_reader: 'Scripture/Creed Reader', service_leader: 'Service Leader' }

/** Every person list managed in the Admin Console (assignment analytics covers the first two). */
export const LOV_ROLES = ['service_leader', 'scripture_reader', 'preacher', 'music_lead', 'pastoral_prayer', 'communion_fencing', 'exhortation'] as const
export type LovRole = (typeof LOV_ROLES)[number]
export const LOV_ROLE_NAME: Record<LovRole, string> = {
  service_leader: 'Service Leader', scripture_reader: 'Scripture/Creed Reader', preacher: 'Preacher', music_lead: 'Music Leader',
  pastoral_prayer: 'Pastoral Prayer', communion_fencing: 'Communion Fencing', exhortation: 'CPP Exhortation',
}

export interface SheetValue {
  formattedValue?: string
  effectiveValue?: { numberValue?: number; stringValue?: string; boolValue?: boolean }
}
export interface SheetRow {
  values?: SheetValue[]
}

/** Song positions, as the schedule sync writes them (column-A labels in rows 40 to 48). */
export const SONG_ROWS = {
  preparatory: 'song1', 'congregational 1': 'song2', 'congregational 2': 'song3', 'congregational 3 (confession)': 'song4',
  'congregational 4 (thanksgiving)': 'song5', 'congregational 5 (before sermon)': 'song6', 'congregational 6 (response)': 'song7',
  'introduced new song 1 (cpp)': 'cppSong1', 'introduced new song 2 (cpp)': 'cppSong2',
} as const
export type SongSlot = (typeof SONG_ROWS)[keyof typeof SONG_ROWS]

export interface ServiceEntry {
  date: string
  /** Column letter in the sheet, for checking a value by hand. */
  column: string
  cancelled: boolean
  /** Exactly as written; null when blank or a placeholder such as "TBA". */
  cells: Record<AdminRole, string | null>
  /** Song titles as written, when the worksheet has song rows for this service. */
  songs?: Partial<Record<SongSlot, string>>
}
export interface HistoryIssue {
  kind: 'invalid-date' | 'out-of-order' | 'duplicate-date' | 'multiple-names'
  column: string
  value: string
  message: string
}
export interface ParsedHistory {
  services: ServiceEntry[]
  issues: HistoryIssue[]
}
export class HistoryFormatError extends Error {}

export const columnLetter = (index: number) => {
  let s = ''
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s
  return s
}
const text = (v?: SheetValue) => (v?.formattedValue ?? v?.effectiveValue?.stringValue ?? '').trim()
const PLACEHOLDER = /^(-+|—|–|n\/?a|tba|tbd|\?+|none|x)$/i
const MULTIPLE = /\s\/\s|\s&\s|,|\band\b/i
const CANCELLED = /cancel|no service/i

/** Reads the Revised worksheet's rows (as returned by the Sheets API with grid data). */
export function parseRevised(rows: SheetRow[]): ParsedHistory {
  const label = (r: number) => text(rows[r]?.values?.[1]).toLowerCase().replace(/\s+/g, ' ')
  const find = (test: (s: string) => boolean) => rows.findIndex((_, r) => r > 1 && test(label(r)))
  const leaderRow = find((s) => s === 'service leader')
  const readerRow = find((s) => s === 'scripture/creed reader' || s === 'scripture reader')
  if (leaderRow < 0 || readerRow < 0) throw new HistoryFormatError('The Revised worksheet no longer has "Service Leader" and "Scripture/Creed Reader" labels in column B.')
  const songRows = rows.flatMap((r, i) => {
    const slot = SONG_ROWS[text(r.values?.[0]).toLowerCase().replace(/\s+/g, ' ') as keyof typeof SONG_ROWS]
    return slot ? [[i, slot] as const] : []
  })
  const header = rows[1]?.values ?? []
  const issues: HistoryIssue[] = []
  const dates: { col: number; day: number }[] = []
  for (let col = 3; col < header.length; col++) {
    const cell = header[col]
    const shown = text(cell)
    const n = cell?.effectiveValue?.numberValue
    if (n === undefined) {
      if (shown) issues.push({ kind: 'invalid-date', column: columnLetter(col), value: shown, message: `"${shown}" in row 2 is not a date.` })
      continue
    }
    dates.push({ col, day: Math.round(n) })
  }
  // The workbook's confirmed exception, as the schedule sync handles it: the five January columns
  // after 27 December 2026 hold 2026 dates meant as 2027. No other year is ever adjusted.
  const dec = dates.findIndex((d) => d.day === isoToSerial('2026-12-27'))
  const jan = dates.slice(dec + 1, dec + 6)
  if (dec >= 0 && jan.length === 5 && jan.every((d, i) => d.col === dates[dec].col + i + 1 && d.day === isoToSerial('2026-01-03') + 7 * i)) {
    for (const d of jan) d.day += 365
  }
  const services: ServiceEntry[] = []
  let last = -Infinity
  for (const { col, day } of dates) {
    const date = serialToIso(day)
    const column = columnLetter(col)
    if (day === last) {
      issues.push({ kind: 'duplicate-date', column, value: date, message: `${date} appears more than once; only the first column is counted.` })
      continue
    }
    if (day < last) {
      issues.push({ kind: 'out-of-order', column, value: date, message: `${date} is earlier than the column before it, so it is not counted. Check its year.` })
      continue
    }
    last = day
    const cell = (row: number) => {
      const v = text(rows[row]?.values?.[col])
      if (!v || PLACEHOLDER.test(v)) return null
      if (MULTIPLE.test(v)) issues.push({ kind: 'multiple-names', column, value: v, message: `${date}: "${v}" may name more than one person; it is counted as one name.` })
      return v
    }
    const reader = cell(readerRow)
    const leader = cell(leaderRow)
    const cancelled = CANCELLED.test(text(rows[0]?.values?.[col])) || [reader, leader].some((v) => v !== null && CANCELLED.test(v))
    const entry: ServiceEntry = { date, column, cancelled, cells: { scripture_reader: cancelled && reader && CANCELLED.test(reader) ? null : reader, service_leader: cancelled && leader && CANCELLED.test(leader) ? null : leader } }
    if (songRows.length) {
      const songs: Partial<Record<SongSlot, string>> = {}
      for (const [row, slot] of songRows) {
        const t = text(rows[row]?.values?.[col])
        if (t && !PLACEHOLDER.test(t)) songs[slot] = t
      }
      if (Object.keys(songs).length) entry.songs = songs
    }
    services.push(entry)
  }
  return { services, issues }
}

// ---- people and names ----

export interface VolunteerRoleState {
  role: LovRole
  /** How this list shows the person, when it differs from their name. */
  label?: string | null
  /** Position in this list (falls back to the person's own order). */
  order?: number | null
  updatedAt?: string | null
  active: boolean
  from: string | null
  until: string | null
}
export interface Volunteer {
  id: string
  name: string
  active: boolean
  order: number
  notes?: string | null
  roles: VolunteerRoleState[]
  aliases: { id: string; alias: string; normalized: string }[]
}

/** The same normalization as public.normalize_volunteer_name in the database. */
export const normalizeName = (s: string) => s.toLowerCase().replace(/\./g, '').replace(/\s+/g, ' ').trim()

/** Exact matching only: the current name or an alias the administrators confirmed. */
export function buildMatcher(volunteers: readonly Volunteer[]) {
  const map = new Map<string, string>()
  for (const v of volunteers) {
    map.set(normalizeName(v.name), v.id)
    for (const a of v.aliases) map.set(a.normalized, v.id)
  }
  return (raw: string): string | null => map.get(normalizeName(raw)) ?? null
}

const HONORIFIC = /^(bro|brother|sis|sister|ptr|pastor|ps|deacon|dcn|dn|rev|elder)\s+/
const bare = (s: string) => normalizeName(s).replace(HONORIFIC, '')
/**
 * A suggestion only, never applied automatically: the one listed person whose name without title
 * equals the historical name, or failing that, whose first name does. None when it isn't unique.
 */
export function suggestMatch(raw: string, volunteers: readonly Volunteer[]): { id: string; reason: string } | null {
  const b = bare(raw)
  if (!b) return null
  const same = volunteers.filter((v) => bare(v.name) === b)
  if (same.length === 1) return { id: same[0].id, reason: 'Same name without title' }
  if (b.includes(' ')) return null
  const first = volunteers.filter((v) => bare(v.name).split(' ')[0] === b)
  return first.length === 1 ? { id: first[0].id, reason: 'Same first name' } : null
}

// ---- statistics ----

export type RoleFilter = 'all' | AdminRole
export type Scope = 'historical' | 'upcoming' | 'all'
export interface Filters {
  from: string | null
  to: string | null
  role: RoleFilter
  scope: Scope
}
export interface Assignment {
  date: string
  column: string
  role: AdminRole
  raw: string
  volunteerId: string | null
  /** volunteerId, or the historical name for one no one has been linked to. */
  key: string
  upcoming: boolean
}
export interface Declaration {
  member: string
  start: string
  end: string
}

const roleState = (v: Volunteer | undefined, role: AdminRole) => v?.roles.find((r) => r.role === role)
export const eligibleFor = (v: Volunteer, role: AdminRole, date?: string) => {
  const r = roleState(v, role)
  return !!r && v.active && r.active && (!date || ((!r.from || r.from <= date) && (!r.until || date <= r.until)))
}
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000)
const monthsBetween = (from: string, to: string) => {
  const out: string[] = []
  let [y, m] = from.slice(0, 7).split('-').map(Number)
  const [ty, tm] = to.slice(0, 7).split('-').map(Number)
  while (y < ty || (y === ty && m <= tm)) {
    out.push(`${y}-${String(m).padStart(2, '0')}`)
    if (++m > 12) { m = 1; y++ }
  }
  return out
}

export function assignmentsOf(services: readonly ServiceEntry[], match: (raw: string) => string | null, today: string): Assignment[] {
  const out: Assignment[] = []
  for (const s of services) {
    if (s.cancelled) continue
    for (const role of ADMIN_ROLES) {
      const raw = s.cells[role]
      if (!raw) continue
      const volunteerId = match(raw)
      out.push({ date: s.date, column: s.column, role, raw, volunteerId, key: volunteerId ?? 'raw:' + normalizeName(raw), upcoming: s.date >= today })
    }
  }
  return out
}

const inFilters = (date: string, f: Filters, today: string) =>
  (!f.from || date >= f.from) && (!f.to || date <= f.to) && (f.scope === 'all' || (f.scope === 'upcoming' ? date >= today : date < today))

export interface RoleRow {
  key: string
  volunteerId: string | null
  name: string
  /** Current state: null for a historical name not linked to anyone. */
  active: boolean | null
  eligible: boolean
  count: number
  pct: number
  /** Fair share of this period's filled services among people eligible on each date. */
  share: number | null
  last: string | null
  upcoming: number
  joined: string | null
}
export interface PersonRow {
  key: string
  volunteerId: string | null
  name: string
  active: boolean | null
  roles: LovRole[]
  reader: number
  leader: number
  total: number
  uniqueSundays: number
  last: string | null
  next: string | null
}
export interface MonthRow {
  month: string
  reader: number
  leader: number
  unfilledReader: number
  unfilledLeader: number
  future: boolean
}
export interface UpcomingRow {
  date: string
  column: string
  cells: Record<AdminRole, { raw: string | null; volunteerId: string | null; name: string | null; warnings: string[] }>
}
export interface RoleInsight {
  role: AdminRole
  average: number
  highest: number
  lowest: number
  gap: number
  zero: number
  upcoming: number
  notes: string[]
}
export interface Stats {
  range: { from: string | null; to: string | null }
  services: ServiceEntry[]
  cancelled: ServiceEntry[]
  summary: {
    activeVolunteers: number
    services: number
    reader: number
    leader: number
    total: number
    assignedVolunteers: number
    eligibleWithout: number
    unfilledReader: number
    unfilledLeader: number
    upcoming: number
  }
  byRole: Record<AdminRole, RoleRow[]>
  people: PersonRow[]
  monthly: MonthRow[]
  insights: Record<AdminRole, RoleInsight>
  upcoming: UpcomingRow[]
  unmatched: { raw: string; normalized: string; dates: { date: string; role: AdminRole }[]; suggestion: { id: string; reason: string } | null }[]
  eligibilityKnown: boolean
}

const fmt = (iso: string) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })

export function computeStats(
  parsed: ParsedHistory,
  volunteers: readonly Volunteer[],
  filters: Filters,
  today: string,
  declarations: readonly Declaration[] = [],
): Stats {
  const match = buildMatcher(volunteers)
  const byId = new Map(volunteers.map((v) => [v.id, v]))
  const all = assignmentsOf(parsed.services, match, today)
  const services = parsed.services.filter((s) => !s.cancelled && inFilters(s.date, filters, today))
  const cancelled = parsed.services.filter((s) => s.cancelled && inFilters(s.date, filters, today))
  const picked = all.filter((a) => inFilters(a.date, filters, today))
  const roles = filters.role === 'all' ? ADMIN_ROLES : [filters.role]
  const nameOf = (a: { volunteerId: string | null; raw: string }) => (a.volunteerId ? byId.get(a.volunteerId)!.name : a.raw)

  const byRole = {} as Record<AdminRole, RoleRow[]>
  const insights = {} as Record<AdminRole, RoleInsight>
  for (const role of ADMIN_ROLES) {
    const mine = picked.filter((a) => a.role === role)
    const rows = new Map<string, RoleRow>()
    const row = (key: string, volunteerId: string | null, name: string): RoleRow => {
      let r = rows.get(key)
      if (!r) {
        const v = volunteerId ? byId.get(volunteerId) : undefined
        const st = roleState(v, role)
        r = { key, volunteerId, name, active: v ? v.active && !!st?.active : null, eligible: !!v && eligibleFor(v, role), count: 0, pct: 0, share: null, last: null, upcoming: 0, joined: st?.from ?? null }
        rows.set(key, r)
      }
      return r
    }
    for (const v of volunteers) if (eligibleFor(v, role)) row(v.id, v.id, v.name)
    for (const a of mine) row(a.key, a.volunteerId, nameOf(a)).count++
    // Fair share: each filled historical service in the period is shared among the people who are
    // eligible for the role (now) and were eligible on that date. Unknown start dates count as eligible.
    const shareable = mine.filter((a) => !a.upcoming)
    for (const a of shareable) {
      const pool = volunteers.filter((v) => eligibleFor(v, role, a.date))
      for (const v of pool) { const r = row(v.id, v.id, v.name); r.share = (r.share ?? 0) + 1 / pool.length }
    }
    const roleAll = all.filter((a) => a.role === role)
    for (const r of rows.values()) {
      r.pct = mine.length ? r.count / mine.length : 0
      r.last = roleAll.filter((a) => a.key === r.key && !a.upcoming).at(-1)?.date ?? null
      r.upcoming = roleAll.filter((a) => a.key === r.key && a.upcoming).length
      if (r.eligible && r.share === null) r.share = 0
    }
    byRole[role] = [...rows.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))

    const eligible = byRole[role].filter((r) => r.eligible)
    const counts = eligible.map((r) => r.count)
    const notes: string[] = []
    const label = ROLE_NAME[role]
    for (const r of eligible) {
      if (r.share !== null && r.share >= 1 && r.count <= r.share - 1) notes.push(`${r.name} has fewer ${label} assignments than a fair share of this period (${r.count} against about ${r.share.toFixed(1)}).`)
      else if (r.share !== null && r.count >= r.share + 1.5) notes.push(`${r.name} has more ${label} assignments than a fair share of this period (${r.count} against about ${r.share.toFixed(1)}).`)
    }
    for (const r of eligible) {
      const since = r.last ? days(r.last, today) : null
      const soon = all.some((a) => a.role === role && a.key === r.key && a.upcoming && days(today, a.date) <= 14)
      if (!soon && (since === null || since > 28)) notes.push(since === null ? `${r.name} has no ${label} assignment in the schedule.` : `${r.name} has not been scheduled as ${label} in the past ${Math.floor(since / 7)} weeks.`)
    }
    const future = parsed.services.filter((s) => !s.cancelled && s.date >= today)
    const open = future.filter((s) => !s.cells[role]).length
    if (open) notes.push(`${open} upcoming ${open === 1 ? 'service still needs' : 'services still need'} a ${label}.`)
    insights[role] = {
      role,
      average: counts.length ? counts.reduce((a, b) => a + b, 0) / counts.length : 0,
      highest: counts.length ? Math.max(...counts) : 0,
      lowest: counts.length ? Math.min(...counts) : 0,
      gap: counts.length ? Math.max(...counts) - Math.min(...counts) : 0,
      zero: counts.filter((c) => c === 0).length,
      upcoming: all.filter((a) => a.role === role && a.upcoming).length,
      notes,
    }
  }

  // Upcoming services, with what needs review.
  const ordered = parsed.services.filter((s) => !s.cancelled)
  const upcoming: UpcomingRow[] = ordered.filter((s) => s.date >= today).map((s) => {
    const prev = ordered[ordered.indexOf(s) - 1]
    const cells = {} as UpcomingRow['cells']
    for (const role of ADMIN_ROLES) {
      const raw = s.cells[role]
      const volunteerId = raw ? match(raw) : null
      const v = volunteerId ? byId.get(volunteerId) : undefined
      const warnings: string[] = []
      if (!raw) warnings.push('Unfilled')
      else if (!v) warnings.push('Not linked to a volunteer')
      else {
        if (!v.active) warnings.push('Inactive volunteer')
        else if (!roleState(v, role)?.active) warnings.push(`No longer a ${ROLE_NAME[role]}`)
        if (declarations.some((d) => d.member === v.name && d.start <= s.date && s.date <= d.end)) warnings.push('Declared unavailable')
        const before = prev?.cells[role]
        if (before && match(before) === volunteerId) warnings.push('Also serves the service before')
      }
      cells[role] = { raw, volunteerId, name: v?.name ?? raw, warnings }
    }
    return { date: s.date, column: s.column, cells }
  })

  // One row per person across both roles, for the comparison table.
  const people = new Map<string, PersonRow>()
  const person = (key: string, volunteerId: string | null, name: string) => {
    let p = people.get(key)
    if (!p) {
      const v = volunteerId ? byId.get(volunteerId) : undefined
      p = { key, volunteerId, name, active: v ? v.active : null, roles: v ? v.roles.filter((r) => r.active).map((r) => r.role) : [], reader: 0, leader: 0, total: 0, uniqueSundays: 0, last: null, next: null }
      people.set(key, p)
    }
    return p
  }
  for (const v of volunteers) if (ADMIN_ROLES.some((r) => eligibleFor(v, r))) person(v.id, v.id, v.name)
  for (const a of picked.filter((x) => roles.includes(x.role))) {
    const p = person(a.key, a.volunteerId, nameOf(a))
    if (a.role === 'scripture_reader') p.reader++
    else p.leader++
  }
  for (const p of people.values()) {
    const mine = picked.filter((a) => a.key === p.key && roles.includes(a.role))
    p.total = p.reader + p.leader
    p.uniqueSundays = new Set(mine.map((a) => a.date)).size
    const ever = all.filter((a) => a.key === p.key)
    p.last = ever.filter((a) => !a.upcoming).at(-1)?.date ?? null
    p.next = ever.find((a) => a.upcoming)?.date ?? null
  }

  // Months in the period, including empty ones.
  const span = services.length ? [services[0].date, services.at(-1)!.date] : null
  const from = filters.from ?? span?.[0] ?? null
  const to = filters.to ?? span?.[1] ?? null
  const monthly: MonthRow[] = from && to ? monthsBetween(from, to).map((month) => {
    const ms = services.filter((s) => s.date.startsWith(month))
    return {
      month,
      reader: ms.filter((s) => s.cells.scripture_reader).length,
      leader: ms.filter((s) => s.cells.service_leader).length,
      unfilledReader: ms.filter((s) => !s.cells.scripture_reader).length,
      unfilledLeader: ms.filter((s) => !s.cells.service_leader).length,
      future: month > today.slice(0, 7),
    }
  }) : []

  // Historical names no one is linked to, with where they appear.
  const unmatchedMap = new Map<string, Stats['unmatched'][number]>()
  for (const a of all) {
    if (a.volunteerId) continue
    const n = normalizeName(a.raw)
    const u = unmatchedMap.get(n) ?? { raw: a.raw, normalized: n, dates: [], suggestion: suggestMatch(a.raw, volunteers) }
    u.dates.push({ date: a.date, role: a.role })
    unmatchedMap.set(n, u)
  }

  const activeVolunteers = volunteers.filter((v) => ADMIN_ROLES.some((r) => eligibleFor(v, r))).length
  const reader = picked.filter((a) => a.role === 'scripture_reader').length
  const leader = picked.filter((a) => a.role === 'service_leader').length
  const assigned = new Set(picked.filter((a) => a.volunteerId && roles.includes(a.role)).map((a) => a.volunteerId))
  return {
    range: { from, to },
    services,
    cancelled,
    summary: {
      activeVolunteers,
      services: services.length,
      reader,
      leader,
      total: reader + leader,
      assignedVolunteers: assigned.size,
      eligibleWithout: volunteers.filter((v) => roles.some((r) => eligibleFor(v, r)) && !assigned.has(v.id)).length,
      unfilledReader: services.filter((s) => !s.cells.scripture_reader).length,
      unfilledLeader: services.filter((s) => !s.cells.service_leader).length,
      upcoming: picked.filter((a) => a.upcoming).length,
    },
    byRole,
    people: [...people.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name)),
    monthly,
    insights,
    upcoming,
    unmatched: [...unmatchedMap.values()].sort((a, b) => b.dates.length - a.dates.length || a.raw.localeCompare(b.raw)),
    eligibilityKnown: volunteers.every((v) => v.roles.every((r) => !r.active || !!r.from)),
  }
}

export interface Profile {
  volunteer: Volunteer
  assignments: Assignment[]
  byRole: Record<AdminRole, number>
  total: number
  uniqueSundays: number
  thisYear: number
  thisMonth: number
  upcoming: Assignment[]
  first: string | null
  last: string | null
  next: string | null
  weeksSince: number | null
  monthly: { month: string; reader: number; leader: number }[]
}

export function computeProfile(parsed: ParsedHistory, volunteers: readonly Volunteer[], id: string, from: string | null, to: string | null, today: string): Profile | null {
  const volunteer = volunteers.find((v) => v.id === id)
  if (!volunteer) return null
  const every = assignmentsOf(parsed.services, buildMatcher(volunteers), today).filter((a) => a.volunteerId === id)
  const assignments = every.filter((a) => (!from || a.date >= from) && (!to || a.date <= to))
  const past = every.filter((a) => !a.upcoming)
  const last = past.at(-1)?.date ?? null
  const months = assignments.length ? monthsBetween(assignments[0].date, assignments.at(-1)!.date) : []
  return {
    volunteer,
    assignments,
    byRole: { scripture_reader: assignments.filter((a) => a.role === 'scripture_reader').length, service_leader: assignments.filter((a) => a.role === 'service_leader').length },
    total: assignments.length,
    uniqueSundays: new Set(assignments.map((a) => a.date)).size,
    thisYear: every.filter((a) => a.date.startsWith(today.slice(0, 4))).length,
    thisMonth: every.filter((a) => a.date.startsWith(today.slice(0, 7))).length,
    upcoming: every.filter((a) => a.upcoming),
    first: every[0]?.date ?? null,
    last,
    next: every.find((a) => a.upcoming)?.date ?? null,
    weeksSince: last ? Math.floor(days(last, today) / 7) : null,
    monthly: months.map((month) => ({
      month,
      reader: assignments.filter((a) => a.date.startsWith(month) && a.role === 'scripture_reader').length,
      leader: assignments.filter((a) => a.date.startsWith(month) && a.role === 'service_leader').length,
    })),
  }
}

export const formatDate = fmt
export const manilaToday = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(now)

/** Spreadsheet-safe CSV: values that a spreadsheet would run as a formula are prefixed with '. */
export function toCsv(rows: (string | number | null | undefined)[][]): string {
  const cell = (v: string | number | null | undefined) => {
    let s = v === null || v === undefined ? '' : String(v)
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n'
}
