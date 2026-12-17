/**
 * Song-library logic shared by the browser app and the server endpoints.
 * No song titles live in this repository: everything here works on whatever the
 * live SongList sheet returns.
 */

export interface Song {
  title: string
  themes?: string[]
  titleUrls?: string[]
  extraLyrics?: string[]
  extraChords?: string[]
  /** ISO date, null when blank, or unrecognized sheet text for a visible warning. */
  lastSung: string | null
  /** Direct link when known; null when the cell is empty or says "NONE" / "-". */
  lyricsUrl: string | null
  chordsUrl: string | null
  /** True when the cell has text (e.g. "Lyrics") but its URL isn't readable from this source. */
  lyricsInSheet?: boolean
  chordsInSheet?: boolean
  /** "WORDS AND MUSIC BY", when the sheet has it: the bulletin's attribution line. */
  author?: string
}

/** Header labels in the SongList sheet. Columns are found by these, never by position. */
export const COLUMNS = {
  title: 'TITLE OF SONGS',
  lyrics: 'Lyrics Link',
  lastSung: 'Last Sung',
  chords: 'Chords Link',
  theme: 'THEME',
  author: 'WORDS AND MUSIC BY',
} as const

export const COMMUNION_SONG = 'Behold The Lamb'

/** Comparable form of a title: case, spacing and quote style don't matter. */
export function normalizeTitle(title: string): string {
  return title
    .normalize('NFKC')
    .replace(/[‘’ʼ]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase()
}

export function sameHeader(a: unknown, b: string): boolean {
  return typeof a === 'string' && a.trim().toLowerCase() === b.toLowerCase()
}

/** "-", "NONE" and blanks mean "no link". */
export function isEmptyLinkText(text: string | null | undefined): boolean {
  return !text || /^(-+|none|n\/a)$/i.test(text.trim())
}

export function isHttpUrl(text: string | null | undefined): text is string {
  if (!text || !/^https?:\/\/[^\s\\]+$/i.test(text.trim())) return false
  try {
    const url = new URL(text)
    return !!url.hostname && !url.username && !url.password
  } catch {
    return false
  }
}

export function isYouTubeVideo(href: string): boolean {
  if (!isHttpUrl(href)) return false
  const { hostname, pathname, searchParams } = new URL(href)
  const id = /^[\w-]{11}$/
  if (hostname === 'youtu.be') return id.test(pathname.slice(1))
  if (!/^(?:www\.|m\.|music\.)?youtube\.com$/.test(hostname)) return false
  if (pathname === '/watch') return id.test(searchParams.get('v') ?? '')
  return /^\/(?:shorts|live|embed)\/[\w-]{11}\/?$/.test(pathname)
}

export function parseThemes(text?: string | null): string[] {
  const labels = (text ?? '').split(',').map((s) => s.trim().replace(/\s+/g, ' ')).filter(Boolean)
  return [...new Set(labels.map(displaySongTitle))].sort((a, b) => a.localeCompare(b, 'en'))
}

/** Keep invalid values distinguishable from never-sung songs. */
export function sheetDate(value: unknown): string | null {
  const raw = String(value ?? '').trim()
  if (!raw) return null
  if (typeof value === 'number' || /^\d{5}(?:\.\d+)?$/.test(raw)) {
    const serial = Number(value)
    return serial >= 0 && serial < 2958466 ? serialToIso(serial) : raw
  }
  const gviz = /^Date\((\d{4}),(\d+),(\d+)(?:,\d+)*\)$/.exec(raw)
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw)
  const pad = (n: number) => String(n).padStart(2, '0')
  if (gviz) return [gviz[1], pad(+gviz[2] + 1), pad(+gviz[3])].join('-')
  if (us) return [us[3], pad(+us[1]), pad(+us[2])].join('-')
  return raw
}

/* Google Sheets stores dates as serial days since 1899-12-30. */
const SHEETS_EPOCH = Date.UTC(1899, 11, 30)
const DAY = 86_400_000

export function isoToSerial(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number)
  return Math.round((Date.UTC(y, m - 1, d) - SHEETS_EPOCH) / DAY)
}

export function serialToIso(serial: number): string {
  return new Date(SHEETS_EPOCH + Math.floor(serial) * DAY).toISOString().slice(0, 10)
}

/** The sheet's title for the fixed Communion song, if exactly one row matches. */
export function findCommunionSong(titles: string[]): string | null {
  const target = normalizeTitle(COMMUNION_SONG)
  const exact = titles.filter((t) => normalizeTitle(t) === target)
  if (exact.length === 1) return exact[0]
  if (exact.length > 1) return null
  // e.g. "BEHOLD THE LAMB (COMMUNION HYMN)"
  const qualified = titles.filter((t) => normalizeTitle(t).replace(/\s*\(.*\)\s*$/, '') === target)
  return qualified.length === 1 ? qualified[0] : null
}

/*
 * Display-only title case. The sheet stores titles in capitals; the app keeps those raw
 * titles for matching and Last Sung updates, and formats them only where they're shown.
 */
const MINOR_WORDS = new Set([
  'an', 'and', 'as', 'at', 'but', 'by', 'for', 'from', 'in', 'into', 'is', 'nor', 'of', 'on', 'or', 'the', 'to', 'with',
])

const capitalize = (word: string) =>
  word.replace(/^([^\p{L}\p{N}]*)(\p{L})/u, (_, lead: string, c: string) => lead + c.toUpperCase()).replace(/-(\p{L})/gu, (_, c: string) => '-' + c.toUpperCase())

/**
 * "BEFORE THE THRONE OF GOD ABOVE" → "Before the Throne of God Above".
 * Minor words stay lowercase except at the start or end of the title or of a bracketed part.
 * Names (God, Jesus, Christ…) are never minor words, so they stay capitalized.
 */
export function displaySongTitle(raw: string): string {
  const words = raw.trim().split(/\s+/).filter(Boolean)
  return words
    .map((word, i) => {
      if (/\p{N}/u.test(word)) return word // numbers and labels like "1A" or "121" stay as written
      const lower = word.toLowerCase()
      const core = lower.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
      const opensPart = i === 0 || /^[("“[]/.test(word) || /[:(—–]$/.test(words[i - 1])
      const closesPart = i === words.length - 1 || /[)\]]$/.test(word)
      return !opensPart && !closesPart && MINOR_WORDS.has(core) ? lower : capitalize(lower)
    })
    .join(' ')
}

/** Removes repeats (by normalized title), keeping the first spelling. */
export function dedupeTitles(titles: string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const t of titles) {
    const key = normalizeTitle(t)
    if (!key || seen.has(key)) continue
    seen.add(key)
    out.push(t.trim())
  }
  return out
}

/* ---------- Last Sung planning (used by the server before writing) ---------- */

export interface SheetSongRow {
  /** 1-based sheet row number, as read in this request (never stored). */
  row: number
  title: string
  /** Serial date, or null when the cell is blank / not a date. */
  lastSung: number | null
}

export interface LastSungPlan {
  updates: { title: string; row: number; from: number | null; to: number }[]
  /** Already at this date or a later one: left untouched (keeps repeats idempotent). */
  unchanged: { title: string; current: number }[]
  notFound: string[]
  /** More than one row has this title: skipped rather than guessing. */
  ambiguous: string[]
}

export function planLastSungUpdates(rows: SheetSongRow[], songs: string[], serviceDate: string): LastSungPlan {
  const target = isoToSerial(serviceDate)
  const byTitle = new Map<string, SheetSongRow[]>()
  for (const r of rows) {
    const key = normalizeTitle(r.title)
    if (!key) continue
    byTitle.set(key, [...(byTitle.get(key) ?? []), r])
  }

  const plan: LastSungPlan = { updates: [], unchanged: [], notFound: [], ambiguous: [] }
  for (const title of dedupeTitles(songs)) {
    const matches = byTitle.get(normalizeTitle(title)) ?? []
    if (matches.length === 0) plan.notFound.push(title)
    else if (matches.length > 1) plan.ambiguous.push(title)
    else {
      const [match] = matches
      if (match.lastSung !== null && match.lastSung >= target) {
        plan.unchanged.push({ title: match.title, current: match.lastSung })
      } else {
        plan.updates.push({ title: match.title, row: match.row, from: match.lastSung, to: target })
      }
    }
  }
  return plan
}

/** Request and response of the Last Sung endpoint. */
export interface LastSungRequest {
  serviceDate: string
  songs: string[]
}

export interface LastSungResponse {
  /** True only after the server re-read the sheet and saw every planned value in place. */
  verified: boolean
  updated: string[]
  unchanged: string[]
  notFound: string[]
  ambiguous: string[]
}
