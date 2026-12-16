import { createSign } from 'node:crypto'
import { COLUMNS, isEmptyLinkText, isHttpUrl, sameHeader, parseThemes, sheetDate, type SheetSongRow, type Song } from '../shared/songs.js'

/**
 * Minimal Google Sheets API v4 client (no SDK dependency). Credentials never reach the browser.
 *
 * Production authenticates without any stored key: Vercel issues each function an OIDC token,
 * Google Workload Identity Federation exchanges it, and the service account is impersonated
 * for a one-hour Sheets token. A JSON key (GOOGLE_PRIVATE_KEY) is supported as a fallback.
 */

const SCOPE = 'https://www.googleapis.com/auth/spreadsheets'
const API = 'https://sheets.googleapis.com/v4/spreadsheets'

type GoogleAuth =
  | { kind: 'federated'; audience: string; serviceAccount: string; oidcToken: string }
  | { kind: 'key'; clientEmail: string; privateKey: string }

export interface SheetsConfig {
  auth: GoogleAuth
  spreadsheetId: string
  /** The Google Sheets table holding the songs ("SongList"), or a tab title. */
  sheetName: string
}

export function sheetsConfig(request?: Request, env: NodeJS.ProcessEnv = process.env): SheetsConfig | null {
  const spreadsheetId = env.SONGLIST_SPREADSHEET_ID
  if (!spreadsheetId) return null
  const sheetName = env.SONGLIST_SHEET_NAME || 'SongList'
  const { GCP_PROJECT_NUMBER, GCP_WORKLOAD_IDENTITY_POOL_ID, GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID, GCP_SERVICE_ACCOUNT_EMAIL } = env
  const oidcToken = request?.headers.get('x-vercel-oidc-token') || env.VERCEL_OIDC_TOKEN
  if (GCP_PROJECT_NUMBER && GCP_WORKLOAD_IDENTITY_POOL_ID && GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID && GCP_SERVICE_ACCOUNT_EMAIL && oidcToken) {
    const audience = `//iam.googleapis.com/projects/${GCP_PROJECT_NUMBER}/locations/global/workloadIdentityPools/${GCP_WORKLOAD_IDENTITY_POOL_ID}/providers/${GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID}`
    return { auth: { kind: 'federated', audience, serviceAccount: GCP_SERVICE_ACCOUNT_EMAIL, oidcToken }, spreadsheetId, sheetName }
  }
  if (env.GOOGLE_SERVICE_ACCOUNT_EMAIL && env.GOOGLE_PRIVATE_KEY) {
    return {
      auth: { kind: 'key', clientEmail: env.GOOGLE_SERVICE_ACCOUNT_EMAIL, privateKey: env.GOOGLE_PRIVATE_KEY.replace(/\\n/g, '\n') },
      spreadsheetId,
      sheetName,
    }
  }
  return null
}

let cachedToken: { token: string; expires: number; who: string } | null = null

async function federatedToken(auth: Extract<GoogleAuth, { kind: 'federated' }>): Promise<{ token: string; expires: number }> {
  const sts = await fetch('https://sts.googleapis.com/v1/token', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      grantType: 'urn:ietf:params:oauth:grant-type:token-exchange',
      audience: auth.audience,
      scope: 'https://www.googleapis.com/auth/cloud-platform',
      requestedTokenType: 'urn:ietf:params:oauth:token-type:access_token',
      subjectToken: auth.oidcToken,
      subjectTokenType: 'urn:ietf:params:oauth:token-type:jwt',
    }),
  })
  if (!sts.ok) throw new Error(`Google federation failed (${sts.status})`)
  const federated = ((await sts.json()) as { access_token: string }).access_token
  const res = await fetch(
    `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${encodeURIComponent(auth.serviceAccount)}:generateAccessToken`,
    {
      method: 'POST',
      headers: { authorization: `Bearer ${federated}`, 'content-type': 'application/json' },
      body: JSON.stringify({ scope: [SCOPE], lifetime: '3600s' }),
    },
  )
  if (!res.ok) throw new Error(`Google service account access failed (${res.status})`)
  const data = (await res.json()) as { accessToken: string; expireTime: string }
  return { token: data.accessToken, expires: Date.parse(data.expireTime) }
}

async function keyToken(auth: Extract<GoogleAuth, { kind: 'key' }>): Promise<{ token: string; expires: number }> {
  const now = Math.floor(Date.now() / 1000)
  const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
  const unsigned = `${enc({ alg: 'RS256', typ: 'JWT' })}.${enc({
    iss: auth.clientEmail,
    scope: SCOPE,
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  })}`
  const signature = createSign('RSA-SHA256').update(unsigned).sign(auth.privateKey, 'base64url')
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${signature}` }),
  })
  if (!res.ok) throw new Error(`Google sign-in failed (${res.status})`)
  const data = (await res.json()) as { access_token: string; expires_in: number }
  return { token: data.access_token, expires: Date.now() + data.expires_in * 1000 }
}

async function accessToken(config: SheetsConfig): Promise<string> {
  const who = config.auth.kind === 'key' ? config.auth.clientEmail : config.auth.serviceAccount
  if (cachedToken && cachedToken.who === who && cachedToken.expires > Date.now() + 60_000) return cachedToken.token
  const t = config.auth.kind === 'key' ? await keyToken(config.auth) : await federatedToken(config.auth)
  cachedToken = { ...t, who }
  return t.token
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

let tabCache: { key: string; title: string; until: number } | null = null

/**
 * The tab that holds the SongList table (today "Song List"). Found by the table's name
 * on each new instance, so renaming the tab or moving the table keeps working.
 */
async function songTab(config: SheetsConfig): Promise<string> {
  const key = `${config.spreadsheetId}:${config.sheetName}`
  if (tabCache?.key === key && tabCache.until > Date.now()) return tabCache.title
  const meta = await sheetsFetch<{ sheets?: { properties?: { title?: string }; tables?: { name?: string }[] }[] }>(
    config,
    `?fields=${encodeURIComponent('sheets(properties(title),tables(name))')}`,
  )
  const sheets = meta.sheets ?? []
  const title =
    sheets.find((sh) => sh.tables?.some((t) => t.name === config.sheetName))?.properties?.title ??
    sheets.find((sh) => sh.properties?.title === config.sheetName)?.properties?.title
  if (!title) throw new Error(`No "${config.sheetName}" table or tab in the spreadsheet.`)
  tabCache = { key, title, until: Date.now() + 10 * 60_000 }
  return title
}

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
  const range = encodeURIComponent(quoteSheet(await songTab(config)))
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

interface SongCell {
  formattedValue?: string
  hyperlink?: string
  effectiveValue?: { numberValue?: number }
  userEnteredValue?: { formulaValue?: string }
  textFormatRuns?: { format?: { link?: { uri?: string } } }[]
}

function links(cell?: SongCell): string[] {
  const literal = /^\s*=\s*HYPERLINK\s*\(\s*"((?:[^"]|"")*)"\s*[,;)]/i.exec(cell?.userEnteredValue?.formulaValue ?? '')
  const targets = [
    cell?.hyperlink,
    literal?.[1].replaceAll('""', '"'),
    ...(cell?.textFormatRuns ?? []).map((run) => run.format?.link?.uri),
  ].filter(isHttpUrl)
  if (!targets.length && isHttpUrl(cell?.formattedValue)) targets.push(cell.formattedValue)
  return [...new Set(targets.map((url) => url.trim()))]
}

export function songsFromGrid(rowData: { values?: SongCell[] }[]): Song[] {
  const headers = rowData.map((r) => (r.values ?? []).map((c) => c.formattedValue ?? ''))
  const layout = findLayout(headers)
  const theme = headers[layout.headerRow].findIndex((s) => sameHeader(s, COLUMNS.theme))
  const songs: Song[] = []
  for (const row of rowData.slice(layout.headerRow + 1)) {
    const cells = row.values ?? []
    const title = cells[layout.title]?.formattedValue?.trim()
    if (!title) continue
    const date = cells[layout.lastSung]
    const lyrics = cells[layout.lyrics]
    const chords = cells[layout.chords]
    const [lyricsUrl = null, ...extraLyrics] = links(lyrics)
    const [chordsUrl = null, ...extraChords] = links(chords)
    songs.push({
      title, titleUrls: links(cells[layout.title]),
      themes: parseThemes(cells[theme]?.formattedValue),
      lastSung: sheetDate(date?.effectiveValue?.numberValue ?? date?.formattedValue),
      lyricsUrl, chordsUrl,
      ...(extraLyrics.length && { extraLyrics }),
      ...(extraChords.length && { extraChords }),
      lyricsInSheet: !lyricsUrl && !isEmptyLinkText(lyrics?.formattedValue),
      chordsInSheet: !chordsUrl && !isEmptyLinkText(chords?.formattedValue),
    })
  }
  return songs
}

export async function readSongs(config: SheetsConfig): Promise<Song[]> {
  const fields = 'sheets(data(rowData(values(formattedValue,hyperlink,effectiveValue(numberValue),userEnteredValue(formulaValue),textFormatRuns(format(link(uri)))))))'
  const range = encodeURIComponent(quoteSheet(await songTab(config)))
  const data = await sheetsFetch<{
    sheets?: { data?: { rowData?: { values?: SongCell[] }[] }[] }[]
  }>(config, '?ranges=' + range + '&fields=' + encodeURIComponent(fields))
  return songsFromGrid(data.sheets?.[0]?.data?.[0]?.rowData ?? [])
}

/** Writes serial dates into the Last Sung column only. RAW keeps the cell's own date format. */
export async function writeLastSung(config: SheetsConfig, layout: Layout, updates: { row: number; to: number }[]) {
  const col = columnLetter(layout.lastSung)
  const tab = quoteSheet(await songTab(config))
  await sheetsFetch(config, '/values:batchUpdate', {
    method: 'POST',
    body: JSON.stringify({
      valueInputOption: 'RAW',
      data: updates.map((u) => ({ range: `${tab}!${col}${u.row}`, values: [[u.to]] })),
    }),
  })
}
