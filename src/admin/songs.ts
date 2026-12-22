import { groupSheets, indexSheets, findCandidates, type ChordFile } from '../../shared/chords'
import { normalizeTitle, type Song } from '../../shared/songs'
import type { ServiceEntry, SongSlot } from '../../shared/assignmentHistory'
import { TEMPLATES, templateFields } from '../config/templates'
import type { TemplateId } from '../types/liturgy'
import { classifyUsage, usageLabels, type Usage } from '../utils/songPicker'

/**
 * Song Library Analytics, computed in the browser from read-only data:
 * - the live SongList (titles, themes, links, Last Sung, words and music by);
 * - finalized liturgies saved in ECCM Workspace (Supabase);
 * - song rows of the Service Planning "Revised" worksheet;
 * - the chords folder listing (Google Drive).
 *
 * Source precedence, per service date: a finalized liturgy wins; the worksheet is used only for
 * dates with no finalized liturgy. One service is never counted twice. A song in a service on or
 * after today is "scheduled", never "sung"; earlier ones are "recorded selections".
 */
export const SLOT_LABEL: Record<SongSlot, string> = {
  song1: 'Preparatory Song', song2: 'Congregational Song 1', song3: 'Congregational Song 2', song4: 'Song of Confession',
  song5: 'Song of Thanksgiving', song6: 'Song Before Sermon', song7: 'Response Song', cppSong1: 'CPP Song 1', cppSong2: 'CPP Song 2',
}
const SLOTS = Object.keys(SLOT_LABEL) as SongSlot[]

export interface SavedLiturgy {
  date: string
  template: string
  songs: Record<string, string>
  modes: { cppSong1Mode: string | null; cppSong2Mode: string | null }
}
export interface Selection {
  date: string
  slot: SongSlot
  raw: string
  key: string
  source: 'liturgy' | 'worksheet'
  upcoming: boolean
  /** For CPP songs: as recorded in the liturgy, never guessed. */
  cpp?: 'new' | 'reintroduced' | 'not recorded'
}

export function selections(liturgies: readonly SavedLiturgy[], services: readonly ServiceEntry[], today: string): Selection[] {
  const out: Selection[] = []
  const byDate = new Set(liturgies.map((l) => l.date))
  for (const l of liturgies) {
    const fields = new Set(l.template in TEMPLATES ? templateFields(TEMPLATES[l.template as TemplateId]) : SLOTS)
    for (const slot of SLOTS) {
      const raw = (l.songs[slot] ?? '').trim()
      if (!raw || !fields.has(slot)) continue
      const mode = slot === 'cppSong1' ? l.modes.cppSong1Mode : slot === 'cppSong2' ? l.modes.cppSong2Mode : undefined
      out.push({ date: l.date, slot, raw, key: normalizeTitle(raw), source: 'liturgy', upcoming: l.date >= today, cpp: slot.startsWith('cpp') ? (mode === 'new' ? 'new' : mode ? 'reintroduced' : 'not recorded') : undefined })
    }
  }
  for (const s of services) {
    if (s.cancelled || !s.songs || byDate.has(s.date)) continue
    for (const slot of SLOTS) {
      const raw = s.songs[slot]?.trim()
      if (raw) out.push({ date: s.date, slot, raw, key: normalizeTitle(raw), source: 'worksheet', upcoming: s.date >= today, cpp: slot.startsWith('cpp') ? 'not recorded' : undefined })
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date))
}

export interface SongRow {
  key: string
  song: Song | null
  title: string
  count: number
  pct: number
  first: string | null
  last: string | null
  usage: Usage
  chords: 'pdf' | 'link' | 'missing' | 'unknown'
  positions: Partial<Record<SongSlot, number>>
}
export interface SongStats {
  rows: SongRow[]
  library: {
    total: number
    scheduled: number
    unique: number
    neverRecorded: number
    notRecently: number
    cpp: number
    withChords: number | null
    missingChords: number | null
    missingLyrics: number
    missingThemes: number
    duplicates: string[][]
    invalidLastSung: number
  }
  recency: Record<keyof typeof usageLabels, SongRow[]>
  themes: { theme: string; songs: number; selections: number }[]
  unmatched: { raw: string; dates: string[] }[]
  cpp: { date: string; raw: string; slot: SongSlot; kind: Selection['cpp']; inLibrary: boolean; later: number; chords: SongRow['chords'] }[]
  positions: Record<SongSlot, { title: string; count: number }[]>
  coverage: { from: string | null; to: string | null; services: number; liturgies: number; worksheet: number }
}

export function songStats(library: readonly Song[], all: readonly Selection[], chordFiles: readonly ChordFile[] | null, range: { from: string | null; to: string | null }, today: string): SongStats {
  const inRange = (d: string) => (!range.from || d >= range.from) && (!range.to || d <= range.to)
  const picked = all.filter((s) => inRange(s.date) && !s.upcoming)
  const byKey = new Map<string, Song>()
  for (const s of library) if (!byKey.has(normalizeTitle(s.title))) byKey.set(normalizeTitle(s.title), s)
  const index = chordFiles ? indexSheets(groupSheets([...chordFiles])) : null
  const chordsOf = (title: string, song: Song | null): SongRow['chords'] =>
    index && findCandidates(index, title) ? 'pdf' : song?.chordsUrl || song?.chordsInSheet ? 'link' : index ? 'missing' : 'unknown'

  const rows = new Map<string, SongRow>()
  const row = (key: string, title: string) => {
    let r = rows.get(key)
    if (!r) {
      const song = byKey.get(key) ?? null
      r = { key, song, title: song?.title ?? title, count: 0, pct: 0, first: null, last: null, usage: classifyUsage(song?.lastSung ?? null, today), chords: chordsOf(song?.title ?? title, song), positions: {} }
      rows.set(key, r)
    }
    return r
  }
  for (const s of library) row(normalizeTitle(s.title), s.title)
  for (const s of picked) {
    const r = row(s.key, s.raw)
    r.count++
    r.positions[s.slot] = (r.positions[s.slot] ?? 0) + 1
  }
  const everPast = all.filter((s) => !s.upcoming)
  for (const r of rows.values()) {
    r.pct = picked.length ? r.count / picked.length : 0
    const mine = everPast.filter((s) => s.key === r.key)
    r.first = mine[0]?.date ?? null
    r.last = mine.at(-1)?.date ?? null
  }
  const list = [...rows.values()].sort((a, b) => b.count - a.count || a.title.localeCompare(b.title))
  const inLib = list.filter((r) => r.song)

  const recency = Object.fromEntries(Object.keys(usageLabels).map((k) => [k, [] as SongRow[]])) as SongStats['recency']
  for (const r of inLib) if (r.usage in recency) recency[r.usage as keyof typeof usageLabels].push(r)

  const themeMap = new Map<string, { songs: number; selections: number }>()
  for (const r of inLib) for (const t of r.song!.themes ?? []) {
    const e = themeMap.get(t) ?? { songs: 0, selections: 0 }
    e.songs++
    e.selections += r.count
    themeMap.set(t, e)
  }
  const dupes = new Map<string, string[]>()
  for (const s of library) {
    const k = normalizeTitle(s.title).replace(/[^A-Z0-9]/g, '')
    dupes.set(k, [...(dupes.get(k) ?? []), s.title])
  }
  const positions = Object.fromEntries(SLOTS.map((slot) => [slot, list.filter((r) => r.positions[slot]).map((r) => ({ title: r.title, count: r.positions[slot]! })).sort((a, b) => b.count - a.count).slice(0, 8)])) as SongStats['positions']
  const unmatched = new Map<string, { raw: string; dates: string[] }>()
  for (const s of all) if (!byKey.has(s.key) && !(s.slot.startsWith('cpp') && s.cpp === 'new')) {
    const u = unmatched.get(s.key) ?? { raw: s.raw, dates: [] }
    u.dates.push(s.date)
    unmatched.set(s.key, u)
  }
  const dates = [...new Set(all.map((s) => s.date))]
  return {
    rows: list,
    library: {
      total: library.length,
      scheduled: picked.length,
      unique: new Set(picked.map((s) => s.key)).size,
      neverRecorded: inLib.filter((r) => !r.song!.lastSung && !r.last).length,
      notRecently: inLib.filter((r) => r.usage === 'green').length,
      cpp: new Set(all.filter((s) => s.slot.startsWith('cpp')).map((s) => s.key)).size,
      withChords: index ? inLib.filter((r) => r.chords === 'pdf').length : null,
      missingChords: index ? inLib.filter((r) => r.chords === 'missing').length : null,
      missingLyrics: library.filter((s) => !s.lyricsUrl && !s.lyricsInSheet).length,
      missingThemes: library.filter((s) => !s.themes?.length).length,
      duplicates: [...dupes.values()].filter((d) => d.length > 1),
      invalidLastSung: inLib.filter((r) => r.usage === 'invalid').length,
    },
    recency,
    themes: [...themeMap.entries()].map(([theme, v]) => ({ theme, ...v })).sort((a, b) => b.selections - a.selections || b.songs - a.songs),
    unmatched: [...unmatched.values()].sort((a, b) => b.dates.length - a.dates.length),
    cpp: all.filter((s) => s.slot.startsWith('cpp')).map((s) => ({
      date: s.date, raw: s.raw, slot: s.slot, kind: s.cpp, inLibrary: byKey.has(s.key),
      later: all.filter((x) => x.key === s.key && x.date > s.date && !x.upcoming).length,
      chords: chordsOf(byKey.get(s.key)?.title ?? s.raw, byKey.get(s.key) ?? null),
    })),
    positions,
    coverage: { from: dates[0] ?? null, to: dates.at(-1) ?? null, services: dates.length, liturgies: new Set(all.filter((s) => s.source === 'liturgy').map((s) => s.date)).size, worksheet: new Set(all.filter((s) => s.source === 'worksheet').map((s) => s.date)).size },
  }
}

export interface SongProfile {
  row: SongRow
  history: Selection[]
  thisYear: number
  thisMonth: number
  monthly: { month: string; count: number }[]
}
export function songProfile(stats: SongStats, all: readonly Selection[], key: string, today: string): SongProfile | null {
  const row = stats.rows.find((r) => r.key === key)
  if (!row) return null
  const history = all.filter((s) => s.key === key)
  const past = history.filter((s) => !s.upcoming)
  const months = [...new Set(past.map((s) => s.date.slice(0, 7)))].sort()
  return {
    row,
    history,
    thisYear: past.filter((s) => s.date.startsWith(today.slice(0, 4))).length,
    thisMonth: past.filter((s) => s.date.startsWith(today.slice(0, 7))).length,
    monthly: months.map((month) => ({ month, count: past.filter((s) => s.date.startsWith(month)).length })),
  }
}
