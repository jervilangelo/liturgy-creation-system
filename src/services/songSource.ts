import { COLUMNS, isEmptyLinkText, isHttpUrl, sameHeader, type Song } from '../../shared/songs'
import { SONGLIST } from '../config/songList'
import { getAccessToken } from './auth'

export interface SongSource {
  fetchSongs(signal?: AbortSignal): Promise<Song[]>
}

type GvizCell = { v?: unknown; f?: string } | null
interface GvizResponse {
  status: string
  errors?: { detailed_message?: string; message?: string }[]
  table?: { cols: { label: string; type: string }[]; rows: { c: GvizCell[] }[] }
}

const gvizDate = (v: unknown): string | null => {
  const m = typeof v === 'string' ? /^Date\((\d+),(\d+),(\d+)/.exec(v) : null
  if (!m) return null
  const [y, mo, d] = [Number(m[1]), Number(m[2]) + 1, Number(m[3])]
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

/** Parses a Google Visualization (gviz) response into songs. Columns are found by header label. */
export function parseGviz(text: string): Song[] {
  const data = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)) as GvizResponse
  if (data.status !== 'ok' || !data.table) {
    throw new Error(data.errors?.[0]?.detailed_message ?? data.errors?.[0]?.message ?? 'The SongList query failed.')
  }
  const { cols } = data.table
  let rows = data.table.rows.map((r) => r.c ?? [])
  const cellText = (c: GvizCell | undefined) => (c?.v == null ? null : String(c.v))

  let col = (label: string) => cols.findIndex((c) => sameHeader(c.label, label))
  if (col(COLUMNS.title) < 0) {
    // Header wasn't detected as labels: find it among the first rows.
    const headerIndex = rows.slice(0, 20).findIndex((r) => r.some((c) => sameHeader(cellText(c), COLUMNS.title)))
    if (headerIndex < 0) throw new Error(`The sheet has no "${COLUMNS.title}" column.`)
    const header = rows[headerIndex]
    col = (label: string) => header.findIndex((c) => sameHeader(cellText(c), label))
    rows = rows.slice(headerIndex + 1)
  }
  const title = col(COLUMNS.title)
  const lastSung = col(COLUMNS.lastSung) >= 0 ? col(COLUMNS.lastSung) : cols.findIndex((c) => c.type === 'date')
  const lyrics = col(COLUMNS.lyrics)
  const chords = col(COLUMNS.chords)

  const songs: Song[] = []
  for (const row of rows) {
    const name = cellText(row[title])?.trim()
    if (!name) continue
    const lyricsText = lyrics >= 0 ? cellText(row[lyrics]) : null
    const chordsText = chords >= 0 ? cellText(row[chords]) : null
    songs.push({
      title: name,
      lastSung: lastSung >= 0 ? gvizDate(row[lastSung]?.v) : null,
      lyricsUrl: isHttpUrl(lyricsText) ? lyricsText.trim() : null,
      chordsUrl: isHttpUrl(chordsText) ? chordsText.trim() : null,
      // gviz returns a link cell's text ("Lyrics"), not its URL.
      lyricsInSheet: !isHttpUrl(lyricsText) && !isEmptyLinkText(lyricsText),
      chordsInSheet: !isHttpUrl(chordsText) && !isEmptyLinkText(chordsText),
    })
  }
  return songs
}

/**
 * Reads the sheet directly through Google's visualization endpoint. Works because the
 * sheet is viewable by link; read-only and needs no credentials. Every row, every time.
 */
export const gvizSongSource: SongSource = {
  async fetchSongs(signal) {
    const params = new URLSearchParams({ tqx: 'out:json', sheet: SONGLIST.sheetName, _: String(Date.now()) })
    const res = await fetch(
      `https://docs.google.com/spreadsheets/d/${SONGLIST.spreadsheetId}/gviz/tq?${params}`,
      { signal, cache: 'no-store' },
    )
    if (!res.ok) throw new Error(`Google Sheets responded ${res.status}.`)
    return parseGviz(await res.text())
  },
}

/** Reads through the server endpoint (Sheets API), which also returns direct Lyrics/Chords links. */
export const apiSongSource = (url: string): SongSource => ({
  async fetchSongs(signal) {
    const token = await getAccessToken()
    const res = await fetch(url, { signal, cache: 'no-store', headers: token ? { authorization: `Bearer ${token}` } : {} })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(body.error ?? `Song server responded ${res.status}.`)
    return body.songs as Song[]
  },
})

export const songSource: SongSource = SONGLIST.songsApiUrl ? apiSongSource(SONGLIST.songsApiUrl) : gvizSongSource
