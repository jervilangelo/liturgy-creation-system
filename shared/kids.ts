/**
 * Kids Ministry: the live "- NCC Schedule -" workbook, read and planned without side effects.
 *
 * The Google Sheet stays the record of the Sunday School schedule. This module turns its
 * "New City Catechism Curriculum" grid into rows the app can show, and turns a requested
 * change (edit, cancel, reschedule, undo) into one Sheets batchUpdate plus the state the
 * sheet must show afterwards. Planning never writes: the server applies the requests and
 * verifies the result against `expected`.
 *
 * Layout facts (verified against the live sheet, December 2026):
 * - Columns: A Date, B Q#, C Title, D Teacher, E Assistant/s, F Lesson Plan Link,
 *   G Teacher's Guide, H unlabelled curriculum-wide resources (playlist, lyrics).
 * - Each volume has a title row ("Volume 1: …", "Part 3: …") and a "Date | Q# | …" header.
 * - Dates are explicit dates or chains like =A42+7. A cancelled Sunday is its own row
 *   ("NO CLASS (Conference)") inside the chain; holidays may be text ("December-January 3, 2027").
 * - Lessons with no date are not yet scheduled.
 *
 * Rescheduling keeps every lesson row (and its links, chips and formatting) where it is in its
 * volume and changes only dates. Rows that block a Sunday keep their dates and only change
 * position when chronological order needs it. Date formulas are rewritten in the sheet's own
 * =A{previous}+7 style, so the chain keeps working after the change.
 */

export const KIDS_SHEETS = {
  curriculum: 'New City Catechism Curriculum',
  tracker: 'Tracker',
  volunteers: 'NCC Volunteers',
  fund: 'Fund',
  minutes: 'Minutes',
  pasay: 'Kids Outreach-Pasay Bible Study',
} as const
/**
 * Work in progress: while false, the module opens a notice instead of its workspace and the
 * production API refuses every request, so nothing reads or changes the live spreadsheet.
 */
export const KIDS_MINISTRY_AVAILABLE = false
export const KIDS_LIVE_SPREADSHEET = '1MR3YNLHeV09KYyP2T-vlZjEUu0T_i0-ACAvc60mfc-s'

/* ── Sheets cell shapes (the subset requested) ─────────────────────────────── */

export interface CellValue {
  numberValue?: number
  stringValue?: string
  formulaValue?: string
  boolValue?: boolean
}
export interface Cell {
  userEnteredValue?: CellValue
  effectiveValue?: CellValue
  formattedValue?: string
  hyperlink?: string
  textFormatRuns?: { startIndex?: number; format?: { link?: { uri?: string } } }[]
  chipRuns?: { startIndex?: number; chip?: { richLinkProperties?: { uri?: string; mimeType?: string } } }[]
  userEnteredFormat?: { numberFormat?: { type?: string; pattern?: string } }
  dataValidation?: { condition?: { type?: string; values?: { userEnteredValue?: string }[] }; strict?: boolean }
}
export interface GridRow {
  values?: Cell[]
}

/* ── Dates ─────────────────────────────────────────────────────────────────── */

const DAY = 86_400_000
const EPOCH = Date.UTC(1899, 11, 30)
export const serialToIso = (serial: number) => new Date(EPOCH + Math.round(serial) * DAY).toISOString().slice(0, 10)
export const isoToSerial = (iso: string) => Math.round((Date.parse(iso + 'T00:00:00Z') - EPOCH) / DAY)
export const addDaysIso = (iso: string, days: number) => serialToIso(isoToSerial(iso) + days)
export const isSundayIso = (iso: string) => /^\d{4}-\d{2}-\d{2}$/.test(iso) && new Date(iso + 'T00:00:00Z').getUTCDay() === 0
export function manilaDate(now = new Date()): string {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now)
  const get = (t: string) => p.find((x) => x.type === t)!.value
  return `${get('year')}-${get('month')}-${get('day')}`
}
export function longDate(iso: string): string {
  return new Date(iso + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric' })
}
/** Which Sunday of its month a date is: 1–5. */
export const sundayOccurrence = (iso: string) => Math.ceil(Number(iso.slice(8, 10)) / 7)

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
/** "January 10, 2027" or "January 10" (year taken from the row before). Ranges stay text. */
export function parseDateText(text: string, previous: string | null): string | null {
  const m = /^\s*([a-z]+)\.?\s+(\d{1,2})(?:,?\s+(\d{4}))?\s*$/i.exec(text)
  if (!m) return null
  const month = MONTHS.findIndex((n) => n.startsWith(m[1].toLowerCase()) && m[1].length >= 3)
  if (month < 0) return null
  let year = m[3] ? Number(m[3]) : previous ? Number(previous.slice(0, 4)) : NaN
  if (!m[3] && previous && month + 1 < Number(previous.slice(5, 7))) year += 1
  if (!Number.isFinite(year)) return null
  const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(Number(m[2])).padStart(2, '0')}`
  return serialToIso(isoToSerial(iso)) === iso ? iso : null
}

/* ── Links ─────────────────────────────────────────────────────────────────── */

export type LinkKind = 'doc' | 'pdf' | 'slides' | 'sheet' | 'drive' | 'spotify' | 'link'
export interface Link {
  label: string
  url: string
  kind: LinkKind
}
export const isHttpUrl = (s: unknown): s is string => typeof s === 'string' && /^https?:\/\/[^\s]+$/i.test(s.trim())
export function linkKind(url: string, mime?: string): LinkKind {
  if (/spotify\.com/i.test(url)) return 'spotify'
  if (mime === 'application/pdf' || /\.pdf($|\?)/i.test(url)) return 'pdf'
  if (/presentation|slides/i.test(mime ?? '') || /\/presentation\//.test(url)) return 'slides'
  if (/spreadsheet/i.test(mime ?? '') || /\/spreadsheets\//.test(url)) return 'sheet'
  if (/document|wordprocessing|kix/i.test(mime ?? '') || /\/document\//.test(url)) return 'doc'
  if (/drive\.google\.com/.test(url)) return 'drive'
  return 'link'
}

/** Every link in a cell with the text it covers: chips, rich-text runs, cell links, plain URLs. */
export function cellLinks(cell?: Cell): Link[] {
  if (!cell) return []
  const text = cell.formattedValue ?? ''
  const found: { start: number; url: string; mime?: string }[] = []
  for (const run of cell.chipRuns ?? []) {
    const uri = run.chip?.richLinkProperties?.uri
    if (isHttpUrl(uri)) found.push({ start: run.startIndex ?? 0, url: uri, mime: run.chip?.richLinkProperties?.mimeType })
  }
  for (const run of cell.textFormatRuns ?? []) {
    const uri = run.format?.link?.uri
    if (isHttpUrl(uri)) found.push({ start: run.startIndex ?? 0, url: uri })
  }
  const formula = /^\s*=\s*HYPERLINK\s*\(\s*"((?:[^"]|"")*)"/i.exec(cell.userEnteredValue?.formulaValue ?? '')
  if (formula && isHttpUrl(formula[1])) found.push({ start: 0, url: formula[1].replaceAll('""', '"') })
  if (!found.length && isHttpUrl(cell.hyperlink)) found.push({ start: 0, url: cell.hyperlink })
  if (!found.length) for (const m of text.matchAll(/https?:\/\/\S+/g)) found.push({ start: m.index ?? 0, url: m[0] })
  found.sort((a, b) => a.start - b.start)
  const seen = new Set<string>()
  const links: Link[] = []
  found.forEach((f, i) => {
    if (seen.has(f.url)) return
    seen.add(f.url)
    const end = found.slice(i + 1).find((n) => n.start > f.start)?.start ?? text.length
    const label = text.slice(f.start, end).replace(/\s*\|\s*$/, '').trim() || text.trim() || 'Open link'
    links.push({ label, url: f.url.trim(), kind: linkKind(f.url, f.mime) })
  })
  return links
}

/* ── Rows ──────────────────────────────────────────────────────────────────── */

export const COL = { date: 0, lesson: 1, title: 2, teacher: 3, assistants: 4, plan: 5, guide: 6, shared: 7 } as const
const HEADERS: [number, RegExp][] = [
  [COL.date, /^date$/i],
  [COL.lesson, /^q\s*#$/i],
  [COL.title, /^title$/i],
  [COL.teacher, /^teacher$/i],
  [COL.assistants, /^assistant/i],
  [COL.plan, /^lesson plan/i],
]

export type RowKind = 'title' | 'section' | 'header' | 'lesson' | 'special' | 'blank'
export type Status = 'scheduled' | 'completed' | 'cancelled' | 'special' | 'break' | 'unscheduled' | 'open'
export type DateSource = 'formula' | 'explicit' | 'text' | 'none'

export interface ScheduleRow {
  /** Stable identity: L:<lesson> for lessons, S:<label>@<date> for other dated entries. */
  id: string
  /** 1-based row in the sheet. */
  row: number
  kind: RowKind
  section: number
  date: string | null
  dateText: string
  dateSource: DateSource
  /** For a chain formula, the row it adds to. */
  dateRef?: { row: number; days: number }
  hasDateFormat: boolean
  lesson: number | null
  /** Column B as written: the lesson number, or text such as "NO CLASS (Conference)". */
  label: string
  title: string
  teacher: string
  assistants: string
  plan: Link[]
  planText: string
  guide: Link[]
  guideText: string
  status: Status
  /** Fingerprint of everything the app may change in this row. */
  sig: string
}

export interface Section {
  index: number
  title: string
  row: number
  shared: Link[]
  /** Free text in the title row beside the heading (e.g. "Sunday School Break: August"). */
  note: string
}

export interface Schedule {
  rows: ScheduleRow[]
  sections: Section[]
  /** Dates that two rows claim. Rescheduling through them needs review. */
  conflicts: { date: string; ids: string[] }[]
  /** Text dates that cannot be read as one date: the Sundays between their neighbours. */
  spans: { id: string; after: string | null; before: string | null; text: string }[]
}

const text = (cell?: Cell) => (cell?.formattedValue ?? '').trim()
const raw = (cell?: Cell) => cell?.userEnteredValue?.stringValue ?? cell?.formattedValue ?? ''

export function classify(label: string): Status {
  if (/^\s*no\s+class/i.test(label)) return 'cancelled'
  if (/\bbreak\b/i.test(label)) return 'break'
  return 'special'
}
export const isBlocking = (row: ScheduleRow) => row.kind === 'special' && row.date !== null

/** A small, stable, dependency-free hash (FNV-1a, two lanes). Not for security. */
export function hash(value: string): string {
  let a = 0x811c9dc5
  let b = 0x01000193
  for (let i = 0; i < value.length; i++) {
    const c = value.charCodeAt(i)
    a = Math.imul(a ^ c, 0x01000193) >>> 0
    b = Math.imul(b ^ c, 0x5bd1e995) >>> 0
  }
  return a.toString(36) + b.toString(36)
}

export const specialId = (label: string, date: string | null, dateText: string, n = 0) =>
  'S:' + label.replace(/\s+/g, ' ').trim().toLowerCase() + '@' + (date ?? dateText.toLowerCase()) + (n ? '#' + n : '')

export function rowSignature(r: Pick<ScheduleRow, 'date' | 'dateText' | 'label' | 'title' | 'teacher' | 'assistants' | 'plan' | 'guide' | 'planText' | 'guideText'>) {
  return hash(
    JSON.stringify([r.date ?? r.dateText, r.label, r.title, r.teacher, r.assistants, r.planText, r.plan.map((l) => l.url), r.guideText, r.guide.map((l) => l.url)]),
  )
}

/** Reads the curriculum grid. Throws when the column headers are not where they were verified. */
export function parseCurriculum(grid: GridRow[]): Schedule {
  const rows: ScheduleRow[] = []
  const sections: Section[] = []
  const spans: Schedule['spans'] = []
  let sawHeader = false
  let previousDate: string | null = null
  const seen = new Map<string, number>()
  grid.forEach((g, i) => {
    const v = g.values ?? []
    const a = v[COL.date]
    const b = text(v[COL.lesson])
    const aText = text(a)
    const isHeader = HEADERS.every(([c, re]) => re.test(text(v[c])))
    const base = { row: i + 1, section: Math.max(0, sections.length - 1), dateText: aText, hasDateFormat: !!a?.userEnteredFormat?.numberFormat?.type?.includes('DATE') }
    if (isHeader) {
      sawHeader = true
      rows.push(blankRow(base, 'header', 'H:' + base.section))
      return
    }
    if (!b && /^(volume|part)\s+\w+/i.test(aText)) {
      sections.push({ index: sections.length, title: aText, row: i + 1, shared: [], note: v.slice(1).map(text).filter(Boolean).join(' · ') })
      rows.push(blankRow({ ...base, section: sections.length - 1 }, 'section', 'V:' + aText.toLowerCase()))
      return
    }
    if (!sawHeader) {
      rows.push(blankRow(base, 'title', 'T:' + (i + 1) + ':' + aText.toLowerCase()))
      return
    }
    // Date: a number (explicit), a chain formula, a readable text date, or other text.
    let date: string | null = null
    let dateSource: DateSource = 'none'
    let dateRef: ScheduleRow['dateRef']
    const formula = a?.userEnteredValue?.formulaValue
    const num = a?.effectiveValue?.numberValue
    if (formula) {
      dateSource = 'formula'
      const m = /^=\s*A(\d+)\s*\+\s*(\d+)\s*$/i.exec(formula)
      if (m) dateRef = { row: Number(m[1]), days: Number(m[2]) }
      if (typeof num === 'number') date = serialToIso(num)
    } else if (typeof a?.userEnteredValue?.numberValue === 'number') {
      dateSource = 'explicit'
      date = serialToIso(a.userEnteredValue.numberValue)
    } else if (aText) {
      dateSource = 'text'
      date = parseDateText(raw(a), previousDate)
    }
    const lessonNumber = /^\d{1,3}$/.test(b) ? Number(b) : null
    const plan = cellLinks(v[COL.plan])
    const guide = cellLinks(v[COL.guide])
    const shared = cellLinks(v[COL.shared])
    const section = sections[sections.length - 1]
    if (section) for (const l of shared) if (!section.shared.some((s) => s.url === l.url)) section.shared.push(l)
    const fields = {
      ...base,
      date,
      dateSource,
      dateRef,
      label: b,
      title: text(v[COL.title]),
      teacher: raw(v[COL.teacher]).trim(),
      assistants: raw(v[COL.assistants]).trim(),
      plan,
      planText: text(v[COL.plan]),
      guide,
      guideText: text(v[COL.guide]),
    }
    let row: ScheduleRow
    if (lessonNumber !== null) {
      row = { ...fields, id: 'L:' + lessonNumber, kind: 'lesson', lesson: lessonNumber, status: date ? 'scheduled' : 'unscheduled', sig: '' }
    } else if (b || aText || fields.title) {
      // Entries such as "Orientation" may be written in the Title column with Q# left empty.
      const name = b || fields.title
      const baseId = specialId(name, date, aText)
      const n = seen.get(baseId) ?? 0
      seen.set(baseId, n + 1)
      row = { ...fields, id: specialId(name, date, aText, n), kind: 'special', lesson: null, status: name ? classify(name) : 'open', sig: '' }
      if (!date && aText) spans.push({ id: row.id, after: previousDate, before: null, text: aText })
    } else {
      row = blankRow(base, 'blank', 'B:' + (i + 1))
    }
    row.sig = rowSignature(row)
    if (date) {
      for (const s of spans) if (s.before === null && s.id !== row.id) s.before = date
      previousDate = date
    }
    rows.push(row)
  })
  if (!sawHeader) throw new Error('The curriculum headers (Date, Q#, Title, Teacher, Assistant/s, Lesson Plan Link) were not found.')
  const lessons = rows.filter((r) => r.kind === 'lesson')
  const dup = lessons.find((r, i) => lessons.findIndex((o) => o.lesson === r.lesson) !== i)
  if (dup) throw new Error(`Lesson ${dup.lesson} appears twice in the curriculum.`)
  const byDate = new Map<string, string[]>()
  for (const r of rows) if (r.date && (r.kind === 'lesson' || r.kind === 'special')) byDate.set(r.date, [...(byDate.get(r.date) ?? []), r.id])
  const conflicts = [...byDate].filter(([, ids]) => ids.length > 1).map(([date, ids]) => ({ date, ids }))
  return { rows, sections, conflicts, spans }
}

function blankRow(base: { row: number; section: number; dateText: string; hasDateFormat: boolean }, kind: RowKind, id: string): ScheduleRow {
  return { ...base, id, kind, date: null, dateSource: 'none', lesson: null, label: '', title: '', teacher: '', assistants: '', plan: [], planText: '', guide: [], guideText: '', status: 'open', sig: '' }
}

/* ── Rescheduling ──────────────────────────────────────────────────────────── */

export type AssignMode = 'date' | 'lesson'

export interface Context {
  today: string
  /** Lessons recorded as completed in the app. They never move. */
  completed: Set<number>
}

/**
 * Places lessons in curriculum order after `after`. Each lesson takes the earliest free Sunday
 * among the dates the lessons already hold (so gaps the ministry left stay gaps), and the
 * sequence only reaches a new Sunday when those run out. A lesson that can keep its own date
 * ends the chain: everything after it is already in order.
 */
export function reflow(
  lessons: { id: string; date: string }[],
  after: string,
  blocked: (iso: string) => string | null,
  unresolved: (iso: string) => string | null,
) {
  const pool = [...new Set(lessons.map((l) => l.date))].sort()
  const used = new Set<string>()
  const moves = new Map<string, string>()
  const created: string[] = []
  const review: string[] = []
  let prev = after
  for (const lesson of lessons) {
    if (lesson.date > prev && !used.has(lesson.date)) break
    let slot = pool.find((d) => d > prev && !used.has(d))
    if (slot) {
      const why = blocked(slot)
      if (why) review.push(`${longDate(slot)} already has “${why}”. Resolve the duplicate date in the sheet first.`)
    } else {
      slot = addDaysIso(prev, 7)
      for (let guard = 0; guard < 520; guard++) {
        const span = unresolved(slot)
        if (span) review.push(`${longDate(slot)} may fall within “${span}”. Check the new date.`)
        if (!blocked(slot)) break
        slot = addDaysIso(slot, 7)
      }
      created.push(slot)
    }
    used.add(slot)
    if (slot !== lesson.date) moves.set(lesson.id, slot)
    prev = slot
  }
  return { moves, created, review }
}

export interface Fields {
  title: string
  label: string
  teacher: string
  assistants: string
  plan: Link[]
  guide: Link[]
}

export type Op =
  | { kind: 'edit'; id: string; expect: Partial<Fields> & { date?: string | null }; set: Partial<Fields> & { date?: string | null }; assign?: AssignMode }
  | { kind: 'cancel'; id: string; reason: string; label?: string; reschedule: boolean; assign: AssignMode }
  | { kind: 'add'; date: string; label: string }
  | { kind: 'restore'; history: Snapshot }

/** What undo needs: the affected rows as they were, and as the change left them. */
export interface Snapshot {
  before: { id: string; date: string | null; source: DateSource; teacher: string; assistants: string }[]
  after: { id: string; sig: string }[]
  inserted: string[]
}

export interface Change {
  id: string
  lesson: number | null
  label: string
  title: string
  from: string | null
  to: string | null
  kind: 'cancelled' | 'moved' | 'new-date' | 'unscheduled' | 'inserted' | 'removed' | 'edited' | 'kept'
  teacher: [string, string]
  assistants: [string, string]
}

export interface Plan {
  requests: object[]
  expected: { id: string; date: string | null; teacher: string; assistants: string; label: string; title: string; plan: string[]; guide: string[] }[]
  changes: Change[]
  blocked: { date: string; label: string }[]
  created: string[]
  review: string[]
  snapshot: Snapshot
  hash: string
}

export class PlanError extends Error {}

interface Target {
  dates: Map<string, string | null>
  people: Map<string, { teacher: string; assistants: string }>
  cells: Map<string, Partial<Fields>>
  insert: { id: string; label: string; date: string; section: number }[]
  remove: Set<string>
  /** Rows whose date cell should stay a fixed date (undo restores what was there). */
  explicit: Set<string>
}

const lessonsOf = (s: Schedule) => s.rows.filter((r) => r.kind === 'lesson')

function guards(s: Schedule, ctx: Context) {
  const blockedDates = new Map<string, string>()
  for (const r of s.rows) if (isBlocking(r)) blockedDates.set(r.date!, r.label || r.dateText || 'another entry')
  const blocked = (iso: string) => blockedDates.get(iso) ?? null
  const unresolved = (iso: string) => s.spans.find((sp) => (!sp.after || iso > sp.after) && (!sp.before || iso < sp.before))?.text ?? null
  const movable = (moves: Map<string, string | null>) => {
    const problems: string[] = []
    for (const [id, to] of moves) {
      const r = s.rows.find((x) => x.id === id)!
      if (r.lesson !== null && ctx.completed.has(r.lesson)) problems.push(`Lesson ${r.lesson} is recorded as completed and cannot move.`)
      else if (r.date && r.date < ctx.today && to !== r.date) problems.push(`Lesson ${r.lesson} (${longDate(r.date)}) is in the past and cannot move.`)
    }
    return problems
  }
  return { blocked, unresolved, movable }
}

/** Builds the change, preview and Sheets requests for one operation. Never writes. */
export function plan(s: Schedule, op: Op, ctx: Context, sheetId: number): Plan {
  const t: Target = { dates: new Map(), people: new Map(), cells: new Map(), insert: [], remove: new Set(), explicit: new Set() }
  const g = guards(s, ctx)
  const review: string[] = []
  let created: string[] = []
  const lessons = lessonsOf(s)
  const byDate = new Map<string, { teacher: string; assistants: string }>()
  for (const l of lessons) if (l.date) byDate.set(l.date, { teacher: l.teacher, assistants: l.assistants })
  const find = (id: string) => {
    const r = s.rows.find((x) => x.id === id)
    if (!r) throw new PlanError('That class is no longer in the sheet. Refresh and try again.')
    return r
  }
  const followDates = (moves: Map<string, string>, mode: AssignMode) => {
    for (const [id, to] of moves) {
      t.dates.set(id, to)
      if (mode === 'date') t.people.set(id, byDate.get(to) ?? { teacher: '', assistants: '' })
    }
  }

  if (op.kind === 'cancel') {
    const r = find(op.id)
    if (r.kind !== 'lesson' || !r.date) throw new PlanError('Only a scheduled lesson can be cancelled.')
    if (r.date < ctx.today) throw new PlanError('Past classes cannot be cancelled here.')
    if (r.lesson !== null && ctx.completed.has(r.lesson)) throw new PlanError('This class is recorded as completed.')
    const reason = op.reason.trim()
    const label = (op.label?.trim() || (reason ? `NO CLASS (${reason})` : 'NO CLASS')).slice(0, 200)
    const id = specialId(label, r.date, '')
    if (s.rows.some((x) => x.id === id)) throw new PlanError('This Sunday already has the same entry.')
    t.insert.push({ id, label, date: r.date, section: r.section })
    if (op.reschedule) {
      const after = lessons.filter((l) => l.date && l.row > r.row).map((l) => ({ id: l.id, date: l.date! }))
      const result = reflow([{ id: r.id, date: r.date }, ...after], r.date, g.blocked, g.unresolved)
      review.push(...result.review)
      created = result.created
      followDates(result.moves, op.assign)
      if (!result.moves.has(r.id)) throw new PlanError('No later Sunday is available for this lesson.')
    } else {
      t.dates.set(r.id, null)
      if (op.assign === 'date') t.people.set(r.id, { teacher: '', assistants: '' })
    }
  } else if (op.kind === 'edit') {
    const r = find(op.id)
    if (r.kind !== 'lesson' && r.kind !== 'special') throw new PlanError('This row cannot be edited here.')
    const cur: Fields & { date: string | null } = { title: r.title, label: r.label, teacher: r.teacher, assistants: r.assistants, plan: r.plan, guide: r.guide, date: r.date }
    const differs = Object.entries(op.expect).filter(([k, v]) => JSON.stringify(normalize(k, v)) !== JSON.stringify(normalize(k, cur[k as keyof typeof cur])))
    if (differs.length) {
      throw new ConflictError(differs.map(([k]) => ({ field: k, yours: op.expect[k as keyof typeof op.expect], sheet: cur[k as keyof typeof cur] })))
    }
    const set = { ...op.set }
    if ('date' in set && set.date !== r.date) {
      const to = set.date ?? null
      if (r.kind === 'special') {
        if (!to) throw new PlanError('A special entry needs a date.')
        const neighbours = s.rows.filter((x) => (x.kind === 'lesson' || x.kind === 'special') && x.date && x.id !== r.id)
        if (neighbours.some((x) => x.date === to)) throw new PlanError(`${longDate(to)} already has an entry.`)
        t.dates.set(r.id, to)
      } else if (to === null) {
        t.dates.set(r.id, null)
      } else {
        if (!isSundayIso(to)) throw new PlanError('Choose a Sunday.')
        const why = g.blocked(to)
        if (why) throw new PlanError(`${longDate(to)} already has “${why}”.`)
        const before = lessons.filter((l) => l.row < r.row && l.date).at(-1)
        if (before && before.date! >= to) throw new PlanError(`Lesson ${r.lesson} must come after Lesson ${before.lesson} (${longDate(before.date!)}).`)
        const after = lessons.filter((l) => l.row > r.row && l.date).map((l) => ({ id: l.id, date: l.date! }))
        const result = reflow(after, to, g.blocked, g.unresolved)
        review.push(...result.review)
        created = result.created
        t.dates.set(r.id, to)
        followDates(result.moves, op.assign ?? 'date')
        if ((op.assign ?? 'date') === 'date' && !('teacher' in set) && !('assistants' in set)) {
          t.people.set(r.id, byDate.get(to) ?? { teacher: '', assistants: '' })
        }
      }
    }
    delete set.date
    const fields = Object.fromEntries(Object.entries(set).filter(([k, v]) => JSON.stringify(normalize(k, v)) !== JSON.stringify(normalize(k, cur[k as keyof typeof cur]))))
    if ('teacher' in fields || 'assistants' in fields) {
      t.people.set(r.id, { teacher: (fields.teacher as string) ?? t.people.get(r.id)?.teacher ?? r.teacher, assistants: (fields.assistants as string) ?? t.people.get(r.id)?.assistants ?? r.assistants })
      delete fields.teacher
      delete fields.assistants
    }
    if (Object.keys(fields).length) t.cells.set(r.id, fields)
  } else if (op.kind === 'add') {
    const label = op.label.trim().slice(0, 200)
    if (!label) throw new PlanError('Name the activity.')
    if (!isSundayIso(op.date)) throw new PlanError('Choose a Sunday.')
    if (/^\d+$/.test(label)) throw new PlanError('Schedule a curriculum lesson from its own row.')
    const taken = s.rows.find((x) => (x.kind === 'lesson' || x.kind === 'special') && x.date === op.date)
    if (taken) throw new PlanError(taken.kind === 'lesson' ? `Lesson ${taken.lesson} is on ${longDate(op.date)}. Use Cancel Class to replace it.` : `${longDate(op.date)} already has “${taken.label}”.`)
    const dated = s.rows.filter((x) => (x.kind === 'lesson' || x.kind === 'special') && x.date)
    const previous = dated.filter((x) => x.date! < op.date).at(-1) ?? dated[0]
    if (!previous) throw new PlanError('The schedule has no dated rows to place this beside.')
    t.insert.push({ id: specialId(label, op.date, ''), label, date: op.date, section: previous.section })
  } else {
    // Restore: every affected row back to its recorded date and people, inserted rows removed.
    const changed = op.history.after.filter((a) => s.rows.find((r) => r.id === a.id)?.sig !== a.sig)
    const missing = op.history.after.filter((a) => !s.rows.some((r) => r.id === a.id))
    if (missing.length || changed.length) {
      throw new PlanError(
        `These rows changed after the cancellation, so it cannot be undone automatically: ${[...missing, ...changed]
          .map((a) => describe(s.rows.find((r) => r.id === a.id)) ?? a.id)
          .join(', ')}.`,
      )
    }
    for (const id of op.history.inserted) t.remove.add(id)
    for (const b of op.history.before) {
      const r = s.rows.find((x) => x.id === b.id)
      if (!r) continue
      if (r.date !== b.date) t.dates.set(b.id, b.date)
      if (r.teacher !== b.teacher || r.assistants !== b.assistants) t.people.set(b.id, { teacher: b.teacher, assistants: b.assistants })
      if (b.source === 'explicit') t.explicit.add(b.id)
    }
    const moves = new Map([...t.dates].filter(([, to]) => to !== null) as [string, string][])
    const problems = g.movable(new Map(moves))
    if (problems.length) throw new PlanError(problems.join(' '))
  }

  review.push(...g.movable(new Map([...t.dates].filter(([id]) => !(op.kind === 'edit' && id === op.id)))))
  const p = materialize(s, t, sheetId)
  review.push(...p.review)
  const blocked = s.rows
    .filter((r) => isBlocking(r) && p.changes.some((c) => c.kind !== 'kept' && c.to && c.from && r.date! > c.from && r.date! <= (c.to ?? '')))
    .map((r) => ({ date: r.date!, label: r.label || r.dateText }))
  return { ...p, created, blocked, review: [...new Set(review)] }
}

function normalize(key: string, value: unknown) {
  if (key === 'plan' || key === 'guide') return ((value as Link[]) ?? []).map((l) => [l.label.trim(), l.url.trim()])
  return typeof value === 'string' ? value.trim() : value ?? null
}

export class ConflictError extends Error {
  readonly fields: { field: string; yours: unknown; sheet: unknown }[]
  constructor(fields: { field: string; yours: unknown; sheet: unknown }[]) {
    super('The spreadsheet was changed by someone else.')
    this.fields = fields
  }
}

const describe = (r?: ScheduleRow) => (r ? (r.lesson !== null ? `Lesson ${r.lesson}` : r.label || r.dateText) : undefined)

/* ── Materialize: target state → Sheets requests ───────────────────────────── */

interface Slot {
  id: string
  src?: ScheduleRow
  kind: RowKind
  section: number
  date: string | null
  label: string
  inserted?: boolean
  explicit?: boolean
}

function materialize(s: Schedule, t: Target, sheetId: number) {
  const review: string[] = []
  const current: Slot[] = s.rows.map((r) => ({ id: r.id, src: r, kind: r.kind, section: r.section, date: t.dates.has(r.id) ? t.dates.get(r.id)! : r.date, label: r.label, explicit: t.explicit.has(r.id) }))
  // Final order: within each volume, lessons keep their order and dated entries sit by date.
  const final: Slot[] = []
  const sectionIds = [...new Set(current.map((c) => c.section))]
  for (const sec of sectionIds) {
    const rows = current.filter((c) => c.section === sec && !t.remove.has(c.id))
    const leading = rows.findIndex((c) => c.kind !== 'title' && c.kind !== 'section' && c.kind !== 'header')
    const top = leading < 0 ? rows : rows.slice(0, leading)
    const body = leading < 0 ? [] : rows.slice(leading)
    const inserted: Slot[] = t.insert.filter((x) => x.section === sec).map((x) => ({ id: x.id, kind: 'special', section: sec, date: x.date, label: x.label, inserted: true }))
    final.push(...top, ...order(body, inserted))
  }
  // Order must hold across volumes too.
  let last: Slot | null = null
  for (const f of final) {
    if (!f.date || (f.kind !== 'lesson' && f.kind !== 'special')) continue
    if (last && f.date < last.date! && (f.kind === 'lesson' || last.kind === 'lesson'))
      review.push(`${slotName(f)} (${longDate(f.date)}) would come before ${slotName(last)} (${longDate(last.date!)}) in an earlier volume. Review the sheet.`)
    last = f
  }

  // Structural requests on a simulated copy of the sheet.
  const requests: object[] = []
  const layout = current.map((c) => c.id)
  const removed = [...t.remove].map((id) => layout.indexOf(id)).filter((i) => i >= 0).sort((a, b) => b - a)
  for (const i of removed) {
    requests.push({ deleteDimension: { range: { sheetId, dimension: 'ROWS', startIndex: i, endIndex: i + 1 } } })
    layout.splice(i, 1)
  }
  for (const x of t.insert) {
    // Insert at the end of its volume, inheriting the row above's format; the moves below place it.
    const lastOfSection = layout.reduce((acc, id, i) => (sectionOf(id) === x.section ? i : acc), -1)
    const at = lastOfSection + 1
    requests.push({ insertDimension: { range: { sheetId, dimension: 'ROWS', startIndex: at, endIndex: at + 1 }, inheritFromBefore: true } })
    layout.splice(at, 0, x.id)
  }
  function sectionOf(id: string) {
    return current.find((c) => c.id === id)?.section ?? t.insert.find((x) => x.id === id)?.section ?? -1
  }
  const target = final.map((f) => f.id)
  for (let p = 0; p < target.length; p++) {
    if (layout[p] === target[p]) continue
    const from = layout.indexOf(target[p])
    requests.push({ moveDimension: { source: { sheetId, dimension: 'ROWS', startIndex: from, endIndex: from + 1 }, destinationIndex: p } })
    layout.splice(from, 1)
    layout.splice(p, 0, target[p])
  }

  // First row whose position or content changes; every date formula from there is rewritten.
  const originalIndex = new Map(s.rows.map((r, i) => [r.id, i]))
  let start = final.findIndex((f, i) => originalIndex.get(f.id) !== i || f.inserted || t.dates.has(f.id) || t.people.has(f.id) || t.cells.has(f.id))
  if (start < 0) start = final.length
  if (removed.length) start = Math.min(start, removed.at(-1)!)

  const cells: object[] = []
  const write = (row: number, col: number, cell: object, fields: string) =>
    cells.push({ updateCells: { range: { sheetId, startRowIndex: row, endRowIndex: row + 1, startColumnIndex: col, endColumnIndex: col + 1 }, rows: [{ values: [cell] }], fields } })
  const dateFormat = { numberFormat: { type: 'DATE', pattern: 'mmmm d, yyyy' } }
  for (let i = start; i < final.length; i++) {
    const f = final[i]
    if (f.kind !== 'lesson' && f.kind !== 'special') continue
    const src = f.src
    if (src?.dateSource === 'text') continue
    if (!f.date) {
      if (src && src.dateSource !== 'none') write(i, COL.date, {}, 'userEnteredValue')
      continue
    }
    const prev = final[i - 1]
    const chain = prev && prev.date && (prev.kind === 'lesson' || prev.kind === 'special') && prev.src?.dateSource !== 'text' && addDaysIso(prev.date, 7) === f.date
    const wasFormula = !src || src.dateSource === 'formula' || src.dateSource === 'none'
    if (chain && wasFormula && !f.explicit) {
      write(i, COL.date, { userEnteredValue: { formulaValue: `=A${i}+7` } }, 'userEnteredValue')
    } else if (src?.dateSource === 'explicit' && src.date === f.date) {
      continue
    } else {
      const needsFormat = !src?.hasDateFormat
      write(i, COL.date, { userEnteredValue: { numberValue: isoToSerial(f.date) }, ...(needsFormat && { userEnteredFormat: dateFormat }) }, needsFormat ? 'userEnteredValue,userEnteredFormat.numberFormat' : 'userEnteredValue')
    }
  }
  for (let i = 0; i < final.length; i++) {
    const f = final[i]
    if (f.inserted) {
      write(i, COL.lesson, { userEnteredValue: { stringValue: f.label } }, 'userEnteredValue')
      for (const c of [COL.title, COL.teacher, COL.assistants, COL.plan, COL.guide, COL.shared]) write(i, c, {}, 'userEnteredValue')
      cells.push({ mergeCells: { range: { sheetId, startRowIndex: i, endRowIndex: i + 1, startColumnIndex: COL.lesson, endColumnIndex: COL.guide }, mergeType: 'MERGE_ALL' } })
    }
    const people = t.people.get(f.id)
    if (people && f.src) {
      if (people.teacher !== f.src.teacher) write(i, COL.teacher, people.teacher ? { userEnteredValue: { stringValue: people.teacher } } : {}, 'userEnteredValue')
      if (people.assistants !== f.src.assistants) write(i, COL.assistants, people.assistants ? { userEnteredValue: { stringValue: people.assistants } } : {}, 'userEnteredValue')
    }
    const edit = t.cells.get(f.id)
    if (edit) {
      if (edit.title !== undefined) write(i, COL.title, edit.title.trim() ? { userEnteredValue: { stringValue: edit.title.trim() } } : {}, 'userEnteredValue')
      if (edit.label !== undefined && f.kind === 'special') write(i, COL.lesson, { userEnteredValue: { stringValue: edit.label.trim() } }, 'userEnteredValue')
      if (edit.plan !== undefined) write(i, COL.plan, linkCell(edit.plan), 'userEnteredValue,textFormatRuns,chipRuns')
      if (edit.guide !== undefined) write(i, COL.guide, linkCell(edit.guide), 'userEnteredValue,textFormatRuns,chipRuns')
    }
  }
  requests.push(...cells)

  // What the sheet must show afterwards, and what changes for people reading the preview.
  const expected = final.map((f) => {
    const src = f.src
    const people = t.people.get(f.id)
    const edit = t.cells.get(f.id) ?? {}
    return {
      id: f.id,
      date: src?.dateSource === 'text' ? src.date : f.date,
      teacher: people?.teacher ?? src?.teacher ?? '',
      assistants: people?.assistants ?? src?.assistants ?? '',
      label: edit.label?.trim() ?? f.label,
      title: edit.title?.trim() ?? src?.title ?? '',
      plan: (edit.plan ?? src?.plan ?? []).map((l) => l.url),
      guide: (edit.guide ?? src?.guide ?? []).map((l) => l.url),
    }
  })
  const changes: Change[] = []
  for (const f of final) {
    const src = f.src
    const e = expected.find((x) => x.id === f.id)!
    if (f.inserted) {
      changes.push({ id: f.id, lesson: null, label: f.label, title: '', from: null, to: f.date, kind: 'inserted', teacher: ['', ''], assistants: ['', ''] })
      continue
    }
    if (!src || (src.kind !== 'lesson' && src.kind !== 'special')) continue
    const moved = src.date !== e.date
    const people = src.teacher !== e.teacher || src.assistants !== e.assistants
    const edited = t.cells.has(f.id)
    if (!moved && !people && !edited) continue
    const kind: Change['kind'] = moved ? (e.date === null ? 'unscheduled' : src.date === null ? 'new-date' : 'moved') : 'edited'
    changes.push({ id: f.id, lesson: src.lesson, label: src.label, title: e.title, from: src.date, to: e.date, kind, teacher: [src.teacher, e.teacher], assistants: [src.assistants, e.assistants] })
  }
  for (const id of t.remove) {
    const r = s.rows.find((x) => x.id === id)
    if (r) changes.push({ id, lesson: r.lesson, label: r.label, title: r.title, from: r.date, to: null, kind: 'removed', teacher: [r.teacher, ''], assistants: [r.assistants, ''] })
  }
  const touched = new Set([...changes.map((c) => c.id)])
  const snapshot: Snapshot = {
    before: s.rows.filter((r) => touched.has(r.id) || t.dates.has(r.id)).map((r) => ({ id: r.id, date: r.date, source: r.dateSource, teacher: r.teacher, assistants: r.assistants })),
    after: expected.filter((e) => touched.has(e.id) && !t.remove.has(e.id)).map((e) => ({ id: e.id, sig: '' })),
    inserted: t.insert.map((x) => x.id),
  }
  const basis = s.rows.slice(Math.min(start, s.rows.length)).map((r) => r.id + r.sig + (r.dateRef ? r.dateRef.row : '')).join('|')
  return { requests, expected, changes, review, snapshot, hash: hash(JSON.stringify(requests) + '§' + basis + '§' + start) }
}

const slotName = (f: Slot) => (f.src?.lesson != null ? `Lesson ${f.src.lesson}` : f.label || 'An entry')

/**
 * Orders one volume's rows. Lessons keep their curriculum order; dated entries sit by date; rows
 * without a date stay right after the row they follow now; new entries go in by date.
 */
function order(body: Slot[], inserted: Slot[]): Slot[] {
  const pos = new Map(body.map((b, i) => [b.id, i]))
  const lessons = body.filter((b) => b.kind === 'lesson')
  const lastDated = lessons.map((l) => !!l.date).lastIndexOf(true)
  const key = new Map<string, string>()
  let prevLesson = ''
  lessons.forEach((l, i) => {
    key.set(l.id, l.date ?? (i > lastDated ? '\uffff' : prevLesson))
    if (l.date) prevLesson = l.date
  })
  let prev = ''
  for (const b of body) {
    if (b.kind === 'lesson') prev = key.get(b.id)!
    else {
      prev = b.date ?? prev
      key.set(b.id, prev)
    }
  }
  const others = body.filter((b) => b.kind !== 'lesson')
  for (const x of inserted) {
    key.set(x.id, x.date ?? '')
    const at = others.findIndex((o) => key.get(o.id)! > (x.date ?? ''))
    others.splice(at < 0 ? others.length : at, 0, x)
  }
  const out: Slot[] = []
  let i = 0
  let j = 0
  while (i < lessons.length || j < others.length) {
    const l = lessons[i]
    const o = others[j]
    if (!o || (l && !takeOther(o, l))) out.push(lessons[i++])
    else out.push(others[j++])
  }
  return out
  function takeOther(o: Slot, l: Slot) {
    const ko = key.get(o.id)!
    const kl = key.get(l.id)!
    return ko < kl || (ko === kl && (pos.get(o.id) ?? -1) < pos.get(l.id)!)
  }
}

function linkCell(links: Link[]): object {
  const clean = links.filter((l) => isHttpUrl(l.url)).map((l) => ({ label: (l.label.trim() || 'Open link').replace(/\n/g, ' '), url: l.url.trim() }))
  if (!clean.length) return {}
  let textValue = ''
  const runs: object[] = []
  clean.forEach((l, i) => {
    if (i) {
      runs.push({ startIndex: textValue.length, format: {} })
      textValue += '\n'
    }
    runs.push({ startIndex: textValue.length, format: { link: { uri: l.url } } })
    textValue += l.label
  })
  return { userEnteredValue: { stringValue: textValue }, textFormatRuns: runs }
}

/** Compares the sheet after a write with what the plan expected. Empty means verified. */
export function verify(after: Schedule, expected: Plan['expected']): string[] {
  const problems: string[] = []
  const rows = new Map(after.rows.map((r) => [r.id, r]))
  for (const e of expected) {
    if (!/^[LS]:/.test(e.id)) continue
    const r = rows.get(e.id)
    if (!r) {
      problems.push(`${e.id} is missing`)
      continue
    }
    if (r.date !== e.date) problems.push(`${e.id} date ${r.date} ≠ ${e.date}`)
    if (r.teacher !== e.teacher || r.assistants !== e.assistants) problems.push(`${e.id} people differ`)
    if (r.label !== e.label || r.title !== e.title) problems.push(`${e.id} text differs`)
    if (JSON.stringify(r.plan.map((l) => l.url)) !== JSON.stringify(e.plan) || JSON.stringify(r.guide.map((l) => l.url)) !== JSON.stringify(e.guide)) problems.push(`${e.id} links differ`)
  }
  const order = after.rows.filter((r) => r.kind === 'lesson' || r.kind === 'special').map((r) => r.id)
  const want = expected.filter((e) => rows.get(e.id)?.kind === 'lesson' || rows.get(e.id)?.kind === 'special').map((e) => e.id)
  if (JSON.stringify(order) !== JSON.stringify(want)) problems.push('row order differs')
  return problems
}

/* ── Tracker ───────────────────────────────────────────────────────────────── */

export interface TrackerTask {
  row: number
  activity: string
  person: string
  status: string
}
export interface TrackerLesson {
  lesson: number
  tasks: TrackerTask[]
}
export interface Tracker {
  lessons: TrackerLesson[]
  /** The names and statuses the sheet's own dropdowns accept. */
  people: string[]
  statuses: string[]
  strictPeople: boolean
}

/** Tracker: B "Lesson No." (one merged block per lesson), C Activity, D Person, E Status. */
export function parseTracker(grid: GridRow[]): Tracker {
  const header = grid.findIndex((r) => /^lesson no/i.test(text(r.values?.[1])) && /^activity$/i.test(text(r.values?.[2])))
  if (header < 0) throw new Error('The Tracker headers (Lesson No., Activity, Person, Status) were not found.')
  const lessons: TrackerLesson[] = []
  let people: string[] = []
  let statuses: string[] = []
  let strictPeople = false
  for (let i = header + 1; i < grid.length; i++) {
    const v = grid[i].values ?? []
    const n = text(v[1])
    const activity = text(v[2])
    if (/^\d+$/.test(n)) lessons.push({ lesson: Number(n), tasks: [] })
    if (!activity || !lessons.length) continue
    lessons.at(-1)!.tasks.push({ row: i + 1, activity, person: raw(v[3]).trim(), status: raw(v[4]) })
    const pv = v[3]?.dataValidation
    if (!people.length && pv?.condition?.type === 'ONE_OF_LIST') {
      people = (pv.condition.values ?? []).map((x) => x.userEnteredValue ?? '').filter(Boolean)
      strictPeople = !!pv.strict
    }
    const sv = v[4]?.dataValidation
    if (!statuses.length && sv?.condition?.type === 'ONE_OF_LIST') statuses = (sv.condition.values ?? []).map((x) => x.userEnteredValue ?? '').filter(Boolean)
  }
  return { lessons, people, statuses, strictPeople }
}

/* ── Food (Fund worksheet) ─────────────────────────────────────────────────── */

export interface MenuItem {
  sunday: number
  food: string
  drinks: string
  centavos: number
}

/** Fund: A Sunday ("1st"…), B Food, C Drinks, D Estimated Budget (pesos). */
export function parseFund(grid: GridRow[]): MenuItem[] {
  const menu: MenuItem[] = []
  for (const r of grid.slice(1)) {
    const v = r.values ?? []
    const m = /^(\d)(st|nd|rd|th)$/i.exec(text(v[0]))
    const cost = v[3]?.effectiveValue?.numberValue
    if (!m || !text(v[1])) continue
    menu.push({ sunday: Number(m[1]), food: text(v[1]), drinks: text(v[2]), centavos: typeof cost === 'number' ? Math.round(cost * 100) : 0 })
  }
  return menu
}

export type FoodChoice = { kind: 'menu'; sunday: number } | { kind: 'custom'; food: string; drinks: string; centavos: number } | { kind: 'none' }
export interface Food {
  /** What is served; null when a choice is still needed (a fifth Sunday with no menu). */
  food: string | null
  drinks: string
  centavos: number
  source: 'suggested' | 'override' | 'none' | 'needed'
}

export const foodLabel = (food: string, drinks: string) => [food, drinks].filter(Boolean).join(' + ')

/** The date's food: a saved choice for that date, else the Fund menu for that Sunday of the month. */
export function foodFor(date: string, menu: MenuItem[], override?: FoodChoice | null): Food {
  if (override?.kind === 'none') return { food: '', drinks: '', centavos: 0, source: 'none' }
  if (override?.kind === 'custom') return { food: override.food, drinks: override.drinks, centavos: override.centavos, source: 'override' }
  const n = override?.kind === 'menu' ? override.sunday : sundayOccurrence(date)
  const item = menu.find((m) => m.sunday === n)
  if (!item) return { food: null, drinks: '', centavos: 0, source: 'needed' }
  return { food: item.food, drinks: item.drinks, centavos: item.centavos, source: override ? 'override' : 'suggested' }
}

/** Distinct Fund menus, for the food picker. */
export function menuOptions(menu: MenuItem[]) {
  const out: { key: string; sunday: number; food: string; drinks: string; centavos: number }[] = []
  for (const m of menu) if (!out.some((o) => o.food === m.food && o.drinks === m.drinks)) out.push({ key: 'menu:' + m.sunday, ...m })
  return out
}

/* ── Money ─────────────────────────────────────────────────────────────────── */

/** "1,500.50" → 150050 centavos; null when not a valid positive peso amount. */
export function parsePesos(input: string): number | null {
  const s = input.replace(/[₱,\s]/g, '')
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(s)) return null
  const [whole, frac = ''] = s.split('.')
  return Number(whole) * 100 + Number((frac + '00').slice(0, 2))
}
export function pesos(centavos: number): string {
  const sign = centavos < 0 ? '−' : ''
  const abs = Math.abs(centavos)
  return `${sign}₱${Math.floor(abs / 100).toLocaleString('en-US')}.${String(abs % 100).padStart(2, '0')}`
}
