import { displaySongTitle, parseThemes } from './songs.js'
import { youtubeId } from './youtube.js'

/**
 * Song Suggestion: proposed songs for Congregational Prayer and Praise (CPP, every second Sunday).
 *
 * Records live in the SongList spreadsheet's "Proposed New Songs" tab. Its original columns are
 * Song Title | Schedule (the CPP month, a date shown as "October 2026") | Links; Song Suggestion
 * adds Words & Music By | Theme | Suggested By | Date Suggested | Remarks | Status | Record ID to
 * the right. Columns are found by their header labels, so moved or missing columns still work and
 * nothing outside a record's own cells is written.
 *
 * Actual service selections are never stored here: the Liturgy Planning draft and the finalized
 * liturgy stay authoritative. A row's Status records only what the sheet can know (Pending,
 * Finalized, Introduced, Deferred, Withdrawn); Suggested and Scheduled are worked out from the
 * liturgies when shown.
 */
export const SUGGESTION_HEADERS = {
  title: 'Song Title',
  schedule: 'Schedule',
  links: 'Links',
  author: 'Words & Music By',
  theme: 'Theme',
  suggestedBy: 'Suggested By',
  suggestedAt: 'Date Suggested',
  remarks: 'Remarks',
  status: 'Status',
  id: 'Record ID',
} as const
export type SuggestionColumn = keyof typeof SUGGESTION_HEADERS
export const SUGGESTION_COLUMNS = Object.keys(SUGGESTION_HEADERS) as SuggestionColumn[]

export const STORED_STATUSES = ['Pending', 'Finalized', 'Introduced', 'Deferred', 'Withdrawn'] as const
export type StoredStatus = (typeof STORED_STATUSES)[number]
export type DisplayStatus = StoredStatus | 'Suggested' | 'Scheduled'

export interface Suggestion {
  /** Stable identifier (Record ID column); null for rows written before Song Suggestion. */
  id: string | null
  /** 1-based sheet row, as read; only a hint, always re-checked against the title or ID before writing. */
  row: number
  title: string
  /** CPP month (YYYY-MM) from the Schedule column. */
  schedule: string | null
  links: string[]
  /** The first YouTube video among the links, if any. */
  videoId: string | null
  author: string
  themes: string[]
  suggestedBy: string
  /** YYYY-MM-DD (Philippine date). */
  suggestedAt: string | null
  remarks: string
  status: StoredStatus | null
}

export type SuggestionLayout = { headerRow: number } & Record<SuggestionColumn, number>

const norm = (s: unknown) => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase()
const ALT: Partial<Record<SuggestionColumn, string[]>> = { title: ['title', 'song'], links: ['link', 'youtube link'], author: ['words and music by', 'author'], theme: ['themes'], id: ['id'] }

/** Finds the header row (the one with "Song Title") and every known column; -1 when absent. */
export function suggestionLayout(values: unknown[][]): SuggestionLayout | null {
  for (let r = 0; r < Math.min(values.length, 10); r++) {
    const row = values[r] ?? []
    const find = (c: SuggestionColumn) => row.findIndex((cell) => [SUGGESTION_HEADERS[c], ...(ALT[c] ?? [])].some((h) => norm(cell) === h.toLowerCase()))
    const title = find('title')
    if (title < 0) continue
    const out = { headerRow: r } as SuggestionLayout
    for (const c of SUGGESTION_COLUMNS) out[c] = find(c)
    return out
  }
  return null
}

/** Where missing columns go: after the last used header cell, in the standard order. */
export function missingColumns(layout: SuggestionLayout, header: unknown[]): { column: SuggestionColumn; index: number }[] {
  let next = header.reduce<number>((last, cell, i) => (norm(cell) ? i : last), -1) + 1
  return SUGGESTION_COLUMNS.filter((c) => layout[c] < 0).map((column) => ({ column, index: next++ }))
}

// Google Sheets serial dates count days from 1899-12-30.
const EPOCH = Date.UTC(1899, 11, 30)
export const serialToIso = (n: number) => new Date(EPOCH + Math.round(n) * 86_400_000).toISOString().slice(0, 10)
export const isoToSerial = (iso: string) => Math.round((Date.parse(iso + 'T00:00:00Z') - EPOCH) / 86_400_000)

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
/** A Schedule cell (a date serial, or text like "Aug 2025") as YYYY-MM. */
export function scheduleMonth(value: unknown): string | null {
  if (typeof value === 'number' && value > 20000) return serialToIso(value).slice(0, 7)
  const m = /^([a-z]+)\.?\s+(\d{4})$/i.exec(String(value ?? '').trim())
  if (!m) return null
  const i = MONTHS.findIndex((name) => name.startsWith(m[1].toLowerCase().slice(0, 3)))
  return i < 0 ? null : `${m[2]}-${String(i + 1).padStart(2, '0')}`
}
function dateValue(value: unknown): string | null {
  if (typeof value === 'number' && value > 20000) return serialToIso(value)
  const s = String(value ?? '').trim()
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null
}
const asStatus = (v: unknown): StoredStatus | null => STORED_STATUSES.find((s) => s.toLowerCase() === norm(v)) ?? null

/**
 * Reads the tab: `values` unformatted (dates as serials), `links` the hyperlink targets of each
 * row's cells (a title or Links cell may carry one). Blank-title rows are skipped.
 */
export function parseSuggestions(values: unknown[][], links: string[][] = []): { layout: SuggestionLayout | null; suggestions: Suggestion[] } {
  const layout = suggestionLayout(values)
  if (!layout) return { layout, suggestions: [] }
  const cell = (row: unknown[], c: SuggestionColumn) => (layout[c] >= 0 ? row[layout[c]] : undefined)
  const text = (row: unknown[], c: SuggestionColumn) => String(cell(row, c) ?? '').trim()
  const suggestions: Suggestion[] = []
  for (let r = layout.headerRow + 1; r < values.length; r++) {
    const row = values[r] ?? []
    const title = text(row, 'title').replace(/\s+/g, ' ')
    if (!title) continue
    const urls = [...new Set([...text(row, 'links').split(/\s+/).filter((u) => /^https?:\/\//i.test(u)), ...(links[r] ?? [])])]
    suggestions.push({
      id: text(row, 'id') || null,
      row: r + 1,
      title,
      schedule: scheduleMonth(cell(row, 'schedule')),
      links: urls,
      videoId: urls.map((u) => youtubeId(u)).find(Boolean) ?? null,
      author: text(row, 'author'),
      themes: parseThemes(text(row, 'theme')),
      suggestedBy: text(row, 'suggestedBy'),
      suggestedAt: dateValue(cell(row, 'suggestedAt')),
      remarks: text(row, 'remarks'),
      status: asStatus(cell(row, 'status')),
    })
  }
  return { layout, suggestions }
}

/**
 * Title comparison key: case, spacing, punctuation and "&"/"and" differences ignored, so
 * "Tis So Sweet…" matches "'TIS SO SWEET…". Distinct songs may still share a key; callers
 * compare authors before treating a match as the same song.
 */
export function titleKey(title: string): string {
  return title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}
const sameAuthor = (a: string, b: string) => !a.trim() || !b.trim() || titleKey(a) === titleKey(b)

export interface DuplicateCheck {
  /** The matching SongList title, if the song is already registered. */
  songList: string | null
  /** Active suggestions (not withdrawn) for the same song. */
  suggestions: Suggestion[]
}
/** Existing records of a title: the SongList and active suggestions. Different authors are not duplicates. */
export function findDuplicates(title: string, author: string, songTitles: readonly string[], suggestions: readonly Suggestion[], except?: Suggestion | null): DuplicateCheck {
  const key = titleKey(title)
  return {
    songList: songTitles.find((t) => titleKey(t) === key) ?? null,
    suggestions: suggestions.filter((s) => s !== except && (!except || s.row !== except.row) && s.status !== 'Withdrawn' && titleKey(s.title) === key && sameAuthor(s.author, author)),
  }
}

// ---------------------------------------------------------------- CPP Sundays (Asia/Manila dates)
/** The second Sunday of a month (month 1–12), YYYY-MM-DD. */
export function secondSunday(year: number, month: number): string {
  const firstDow = new Date(Date.UTC(year, month - 1, 1)).getUTCDay()
  const day = 1 + ((7 - firstDow) % 7) + 7
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}
/** The next `count` second Sundays on or after `from` (a Philippine date). */
export function cppDates(from: string, count: number): string[] {
  let [y, m] = from.split('-').map(Number)
  const out: string[] = []
  while (out.length < count) {
    const d = secondSunday(y, m)
    if (d >= from) out.push(d)
    if (++m > 12) {
      m = 1
      y++
    }
  }
  return out
}

// ---------------------------------------------------------------- recommendations
export const CPP_SLOTS = ['cppSong1', 'cppSong2'] as const
export type CppSlot = (typeof CPP_SLOTS)[number]

/**
 * The pending queue, oldest first: rows with no CPP month yet and no closing status. Rows written
 * before Song Suggestion have no date and are the oldest, in sheet order. Titles already taken by
 * a liturgy (draft or finalized) are skipped, and so is a second suggestion of the same song.
 */
export function eligibleQueue(suggestions: readonly Suggestion[], taken: ReadonlySet<string>): Suggestion[] {
  const seen = new Set<string>()
  return suggestions
    .filter((s) => !s.schedule && (!s.status || s.status === 'Pending'))
    .slice()
    .sort((a, b) => (a.suggestedAt ?? '').localeCompare(b.suggestedAt ?? '') || a.row - b.row)
    .filter((s) => {
      const key = titleKey(s.title)
      if (!key || taken.has(key) || seen.has(key)) return false
      seen.add(key)
      return true
    })
}

/**
 * Deterministic recommendations for a CPP date: only empty slots get one, in queue order. A slot
 * that already holds a song keeps it; the same song is never recommended twice.
 */
export function recommend(queue: readonly Suggestion[], current: Partial<Record<CppSlot, string | null | undefined>>): Partial<Record<CppSlot, Suggestion>> {
  const out: Partial<Record<CppSlot, Suggestion>> = {}
  const used = new Set(CPP_SLOTS.map((s) => titleKey(current[s] ?? '')).filter(Boolean))
  let i = 0
  for (const slot of CPP_SLOTS) {
    if ((current[slot] ?? '').trim()) continue
    while (i < queue.length && used.has(titleKey(queue[i].title))) i++
    if (i >= queue.length) break
    out[slot] = queue[i]
    used.add(titleKey(queue[i++].title))
  }
  return out
}

// ---------------------------------------------------------------- requests
export interface SuggestionInput {
  title: string
  link: string
  author: string
  themes: string[]
  remarks: string
  suggestedBy: string
}
const MAX = { title: 200, link: 500, author: 200, remarks: 1000, suggestedBy: 60, theme: 60 }
const printable = (v: string) => Array.from(v, (ch) => (ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127 ? ' ' : ch)).join('')
const clean = (v: unknown, max: number) => (typeof v === 'string' ? printable(v).replace(/\s+/g, ' ').trim().slice(0, max) : '')

/** Validates a suggestion from the browser; returns the cleaned input or a message. */
export function readSuggestionInput(body: unknown, partial = false): Partial<SuggestionInput> | string {
  if (!body || typeof body !== 'object') return 'Expected a suggestion.'
  const b = body as Record<string, unknown>
  const out: Partial<SuggestionInput> = {}
  if (!partial || 'title' in b) {
    out.title = clean(b.title, MAX.title)
    if (!out.title) return 'Enter the song title.'
  }
  if (!partial || 'link' in b) {
    out.link = clean(b.link, MAX.link)
    if (!out.link) return 'Enter a YouTube link.'
    if (!youtubeId(out.link)) return 'That isn’t a YouTube video link. Use a youtube.com/watch, youtu.be, embed or shorts link.'
  }
  if ('author' in b) out.author = clean(b.author, MAX.author)
  if ('remarks' in b) out.remarks = clean(b.remarks, MAX.remarks)
  if ('suggestedBy' in b) out.suggestedBy = clean(b.suggestedBy, MAX.suggestedBy)
  if ('themes' in b) {
    if (!Array.isArray(b.themes) || b.themes.length > 12) return 'Choose up to 12 themes.'
    out.themes = themeList(b.themes.map((t) => clean(t, MAX.theme)))
  }
  return out
}

/** Themes as the SongList writes them: Title Case, one each regardless of spacing or capitals. */
export function themeList(themes: readonly string[]): string[] {
  const byKey = new Map<string, string>()
  for (const t of themes) {
    const label = displaySongTitle(t.replace(/,/g, ' '))
    if (label && !byKey.has(titleKey(label))) byKey.set(titleKey(label), label)
  }
  return [...byKey.values()]
}

/** A short random Record ID, e.g. "S-7K2Q9F4M". */
export function newRecordId(random: () => number = Math.random): string {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
  return 'S-' + Array.from({ length: 8 }, () => chars[Math.floor(random() * chars.length)]).join('')
}

// ---------------------------------------------------------------- finalized CPP registration
export interface RegisterSong {
  slot: CppSlot
  title: string
  mode: 'new' | 'reintroduced'
}
export type RegistrationStatus = 'pending' | 'appending' | 'registered' | 'listed' | 'reintroduced' | 'failed' | 'superseded'
export interface RegistrationResult {
  slot: CppSlot
  title: string
  status: RegistrationStatus
  detail: string | null
}

export function readRegisterInput(body: unknown): { serviceDate: string; songs: RegisterSong[] } | string {
  if (!body || typeof body !== 'object') return 'Expected a JSON body.'
  const { serviceDate, songs } = body as Record<string, unknown>
  if (typeof serviceDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(serviceDate)) return 'serviceDate must be YYYY-MM-DD.'
  const [y, m] = serviceDate.split('-').map(Number)
  if (secondSunday(y, m) !== serviceDate) return 'Only a second-Sunday CPP service registers songs.'
  if (!Array.isArray(songs) || songs.length > 2) return 'songs must list at most two CPP songs.'
  const out: RegisterSong[] = []
  for (const s of songs as Record<string, unknown>[]) {
    if (!s || !CPP_SLOTS.includes(s.slot as CppSlot) || (s.mode !== 'new' && s.mode !== 'reintroduced')) return 'Each song needs a CPP slot and a mode.'
    const title = clean(s.title, MAX.title)
    if (!title) return 'Each song needs a title.'
    if (out.some((o) => o.slot === s.slot)) return 'Each CPP slot may appear once.'
    out.push({ slot: s.slot as CppSlot, title, mode: s.mode })
  }
  return { serviceDate, songs: out }
}
