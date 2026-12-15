import { createSign } from 'node:crypto'
import { COLUMNS, isEmptyLinkText, isHttpUrl, sameHeader, serialToIso, type SheetSongRow, type Song } from '../shared/songs'

/**
 * Minimal Google Sheets API v4 client using a service account (no SDK dependency).
 * Credentials come only from environment variables and never reach the browser.
 */

const SCOPE = 'https://www.googleapis.com/auth/spreadsheets'
const API = 'https://sheets.googleapis.com/v4/spreadsheets'

export interface SheetsConfig {
  clientEmail: string
  privateKey: string
  spreadsheetId: string
  sheetName: string
}

export function sheetsConfig(env: NodeJS.ProcessEnv = process.env): SheetsConfig | null {
  const { GOOGLE_SERVICE_ACCOUNT_EMAIL, GOOGLE_PRIVATE_KEY, SONGLIST_SPREADSHEET_ID } = env
  if (!GOOGLE_SERVICE_ACCOUNT_EMAIL || !GOOGLE_PRIVATE_KEY || !SONGLIST_SPREADSHEET_ID) return null
  return {
    clientEmail: GOOGLE_SERVICE_ACCOUNT_EMAIL,
    privateKey: GOOGLE_PRIVATE_KEY.replace(/\\n/g, '\n'),
    spreadsheetId: SONGLIST_SPREADSHEET_ID,
    sheetName: env.SONGLIST_SHEET_NAME || 'SongList',
  }
}

let cachedToken: { token: string; expires: number; email: string } | null = null

async function accessToken(config: SheetsConfig): Promise<string> {
  if (cachedToken && cachedToken.email === config.clientEmail && cachedToken.expires > Date.now() + 60_000) {
    return cachedToken.token
  }
  const now = Math.floor(Date.now() / 1000)
  const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
  const unsigned = `${enc({ alg: 'RS256', typ: 'JWT' })}.${enc({
    iss: config.clientEmail,
    scope: SCOPE,
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  })}`
  const signature = createSign('RSA-SHA256').update(unsigned).sign(config.privateKey, 'base64url')
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${unsigned}.${signature}`,
    }),
  })
  if (!res.ok) throw new Error(`Google sign-in failed (${res.status})`)
  const data = (await res.json()) as { access_token: string; expires_in: number }
  cachedToken = { token: data.access_token, expires: Date.now() + data.expires_in * 1000, email: config.clientEmail }
  return data.access_token
}

async function sheetsFetch<T>(config: SheetsConfig, path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API}/${config.spreadsheetId}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${await accessToken(config)}`, 'content-type': 'application/json' },
  })
  if (!res.ok) throw new Error(`Google Sheets request failed (${res.status})`)
  return (await res.json()) as T
}

const quoteSheet = (name: string) => `'${name.replace(/'/g, "''")}'`

export function columnLetter(index: number): string {
  let s = ''
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s
  return s
}

interface Layout {
  headerRow: number // 0-based index into the values array
  title: number
  lastSung: number
  lyrics: number
  chords: number
}

/** Finds the header row and columns by their labels, so moved columns or extra rows above still work. */
export function findLayout(values: unknown[][]): Layout {
  for (let r = 0; r < Math.min(values.length, 20); r++) {
    const row = values[r] ?? []
    const col = (label: string) => row.findIndex((cell) => sameHeader(cell, label))
    const title = col(COLUMNS.title)
    const lastSung = col(COLUMNS.lastSung)
    if (title >= 0 && lastSung >= 0) {
      return { headerRow: r, title, lastSung, lyrics: col(COLUMNS.lyrics), chords: col(COLUMNS.chords) }
    }
  }
  throw new Error(`Could not find the "${COLUMNS.title}" and "${COLUMNS.lastSung}" headers in the sheet.`)
}

/** Every row of the sheet, unformatted (dates as serial numbers). No fixed row range. */
async function readValues(config: SheetsConfig): Promise<unknown[][]> {
  const range = encodeURIComponent(quoteSheet(config.sheetName))
  const data = await sheetsFetch<{ values?: unknown[][] }>(
    config,
    `/values/${range}?valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER`,
  )
  return data.values ?? []
}

export async function readSongRows(config: SheetsConfig): Promise<{ rows: SheetSongRow[]; layout: Layout }> {
  const values = await readValues(config)
  const layout = findLayout(values)
  const rows: SheetSongRow[] = []
  for (let r = layout.headerRow + 1; r < values.length; r++) {
    const title = values[r]?.[layout.title]
    if (typeof title !== 'string' || !title.trim()) continue
    const last = values[r]?.[layout.lastSung]
    rows.push({ row: r + 1, title: title.trim(), lastSung: typeof last === 'number' ? last : null })
  }
  return { rows, layout }
}

/** Songs with their real Lyrics / Chords hyperlinks (readable only through the API). */
export async function readSongs(config: SheetsConfig): Promise<Song[]> {
  const fields = 'sheets(data(rowData(values(formattedValue,hyperlink,effectiveValue))))'
  const data = await sheetsFetch<{
    sheets?: { data?: { rowData?: { values?: { formattedValue?: string; hyperlink?: string; effectiveValue?: { numberValue?: number } }[] }[] }[] }[]
  }>(config, `?ranges=${encodeURIComponent(quoteSheet(config.sheetName))}&includeGridData=true&fields=${encodeURIComponent(fields)}`)
  const rowData = data.sheets?.[0]?.data?.[0]?.rowData ?? []
  const layout = findLayout(rowData.map((r) => (r.values ?? []).map((c) => c.formattedValue ?? null)))
  const link = (cell?: { formattedValue?: string; hyperlink?: string }) => {
    if (cell?.hyperlink && isHttpUrl(cell.hyperlink)) return cell.hyperlink
    return isHttpUrl(cell?.formattedValue) ? cell!.formattedValue!.trim() : null
  }
  const songs: Song[] = []
  for (const row of rowData.slice(layout.headerRow + 1)) {
    const cells = row.values ?? []
    const title = cells[layout.title]?.formattedValue?.trim()
    if (!title) continue
    const serial = cells[layout.lastSung]?.effectiveValue?.numberValue
    const lyrics = layout.lyrics >= 0 ? cells[layout.lyrics] : undefined
    const chords = layout.chords >= 0 ? cells[layout.chords] : undefined
    songs.push({
      title,
      lastSung: typeof serial === 'number' ? serialToIso(serial) : null,
      lyricsUrl: link(lyrics),
      chordsUrl: link(chords),
      lyricsInSheet: !link(lyrics) && !isEmptyLinkText(lyrics?.formattedValue),
      chordsInSheet: !link(chords) && !isEmptyLinkText(chords?.formattedValue),
    })
  }
  return songs
}

/** Writes serial dates into the Last Sung column only. RAW keeps the cell's own date format. */
export async function writeLastSung(config: SheetsConfig, layout: Layout, updates: { row: number; to: number }[]) {
  const col = columnLetter(layout.lastSung)
  await sheetsFetch(config, '/values:batchUpdate', {
    method: 'POST',
    body: JSON.stringify({
      valueInputOption: 'RAW',
      data: updates.map((u) => ({ range: `${quoteSheet(config.sheetName)}!${col}${u.row}`, values: [[u.to]] })),
    }),
  })
}
