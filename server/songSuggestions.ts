import { COLUMNS, sameHeader } from '../shared/songs.js'
import {
  findDuplicates, isoToSerial, missingColumns, newRecordId, parseSuggestions, SUGGESTION_COLUMNS, SUGGESTION_HEADERS, themeList, titleKey,
  type RegisterSong, type RegistrationResult, type RegistrationStatus, type StoredStatus, type Suggestion, type SuggestionColumn, type SuggestionInput, type SuggestionLayout,
} from '../shared/songSuggestions.js'
import { findLayout, quoteSheet, sheetsFetch, type SheetsConfig } from './googleSheets.js'

/**
 * Song Suggestion's spreadsheet work, all server-side (credentials never reach the browser):
 * the "Proposed New Songs" tab (read, add, edit) and registering finalized new CPP songs in the
 * official SongList. Every write names exact cells; nothing else in either tab is touched, text
 * is written as plain strings (never formulas), and each write is read back before it is reported.
 */
export const SUGGESTIONS_GID = 1035228115
const SUGGESTIONS_TITLE = 'Proposed New Songs'

interface CellData {
  userEnteredValue?: { stringValue?: string; numberValue?: number }
  userEnteredFormat?: { numberFormat: { type: 'DATE'; pattern: string } }
}
const str = (v: string): CellData => ({ userEnteredValue: { stringValue: v } })
const date = (iso: string, pattern: string): CellData => ({ userEnteredValue: { numberValue: isoToSerial(iso) }, userEnteredFormat: { numberFormat: { type: 'DATE', pattern } } })
const MONTH_FORMAT = 'mmmm yyyy' // the tab's Schedule cells ("October 2026")
const DAY_FORMAT = 'mmmm d, yyyy'

interface Tabs {
  suggestions: { sheetId: number; title: string }
  songList: { sheetId: number; title: string; tableId: string | null; endRow: number; startCol: number; endCol: number }
}

export async function tabs(config: SheetsConfig, gid = SUGGESTIONS_GID): Promise<Tabs> {
  type Meta = { sheets?: { properties?: { sheetId?: number; title?: string }; tables?: { tableId?: string; name?: string; range?: { startRowIndex?: number; endRowIndex?: number; startColumnIndex?: number; endColumnIndex?: number } }[] }[] }
  const meta = await sheetsFetch<Meta>(config, `?fields=${encodeURIComponent('sheets(properties(sheetId,title),tables(tableId,name,range))')}`)
  const sheets = meta.sheets ?? []
  const sug = sheets.find((s) => s.properties?.sheetId === gid) ?? sheets.find((s) => s.properties?.title === SUGGESTIONS_TITLE)
  if (!sug?.properties?.title) throw new Error(`The "${SUGGESTIONS_TITLE}" tab was not found in the SongList spreadsheet.`)
  const listSheet = sheets.find((s) => s.tables?.some((t) => t.name === config.sheetName)) ?? sheets.find((s) => s.properties?.title === config.sheetName)
  if (!listSheet?.properties?.title) throw new Error(`No "${config.sheetName}" table or tab in the spreadsheet.`)
  const table = listSheet.tables?.find((t) => t.name === config.sheetName)
  return {
    suggestions: { sheetId: sug.properties.sheetId ?? 0, title: sug.properties.title },
    songList: {
      sheetId: listSheet.properties.sheetId ?? 0,
      title: listSheet.properties.title,
      tableId: table?.tableId ?? null,
      endRow: table?.range?.endRowIndex ?? Number.MAX_SAFE_INTEGER,
      startCol: table?.range?.startColumnIndex ?? 0,
      endCol: table?.range?.endColumnIndex ?? 26,
    },
  }
}

interface GridCell { formattedValue?: string; hyperlink?: string; effectiveValue?: { numberValue?: number; stringValue?: string; boolValue?: boolean }; textFormatRuns?: { format?: { link?: { uri?: string } } }[] }
/** A tab's values (numbers as numbers, dates as serials) and each cell's link targets. */
export async function readGrid(config: SheetsConfig, title: string): Promise<{ values: unknown[][]; links: string[][] }> {
  const fields = 'sheets(data(rowData(values(formattedValue,hyperlink,effectiveValue,textFormatRuns(format(link(uri)))))))'
  const data = await sheetsFetch<{ sheets?: { data?: { rowData?: { values?: GridCell[] }[] }[] }[] }>(config, `?ranges=${encodeURIComponent(quoteSheet(title))}&fields=${encodeURIComponent(fields)}`)
  const rows = data.sheets?.[0]?.data?.[0]?.rowData ?? []
  return {
    values: rows.map((r) => (r.values ?? []).map((c) => c.effectiveValue?.numberValue ?? c.effectiveValue?.stringValue ?? c.formattedValue ?? '')),
    links: rows.map((r) => (r.values ?? []).flatMap((c) => [c.hyperlink, ...(c.textFormatRuns ?? []).map((run) => run.format?.link?.uri)]).filter((u): u is string => !!u && /^https?:\/\//i.test(u))),
  }
}

const batch = (config: SheetsConfig, requests: object[]) => (requests.length ? sheetsFetch(config, ':batchUpdate', { method: 'POST', body: JSON.stringify({ requests }) }) : Promise.resolve())
const setCell = (sheetId: number, row0: number, col0: number, cell: CellData) => ({
  updateCells: { range: { sheetId, startRowIndex: row0, endRowIndex: row0 + 1, startColumnIndex: col0, endColumnIndex: col0 + 1 }, rows: [{ values: [cell] }], fields: cell.userEnteredFormat ? 'userEnteredValue,userEnteredFormat.numberFormat' : 'userEnteredValue' },
})

/** The tab's columns, adding any Song Suggestion column that is missing (header cells only). */
function withColumns(values: unknown[][], sheetId: number): { layout: SuggestionLayout; requests: object[] } {
  const parsed = parseSuggestions(values)
  if (!parsed.layout) throw new Error(`The "${SUGGESTIONS_TITLE}" tab has no "Song Title" header.`)
  const layout = { ...parsed.layout }
  const requests: object[] = []
  for (const { column, index } of missingColumns(layout, values[layout.headerRow] ?? [])) {
    layout[column] = index
    requests.push(setCell(sheetId, layout.headerRow, index, str(SUGGESTION_HEADERS[column])))
  }
  return { layout, requests }
}

export async function listSuggestions(config: SheetsConfig): Promise<{ suggestions: Suggestion[]; extended: boolean }> {
  const t = await tabs(config)
  const { values, links } = await readGrid(config, t.suggestions.title)
  const { layout, suggestions } = parseSuggestions(values, links)
  return { suggestions, extended: !!layout && SUGGESTION_COLUMNS.every((c) => layout[c] >= 0) }
}

type Fields = Partial<Record<SuggestionColumn, CellData>>
function cellsFor(input: Partial<SuggestionInput> & { status?: StoredStatus; schedule?: string; suggestedAt?: string; id?: string }): Fields {
  const f: Fields = {}
  if (input.title !== undefined) f.title = str(input.title)
  if (input.link !== undefined) f.links = str(input.link)
  if (input.author !== undefined) f.author = str(input.author)
  if (input.themes !== undefined) f.theme = str(themeList(input.themes).join(', '))
  if (input.suggestedBy !== undefined) f.suggestedBy = str(input.suggestedBy)
  if (input.suggestedAt !== undefined) f.suggestedAt = date(input.suggestedAt, DAY_FORMAT)
  if (input.remarks !== undefined) f.remarks = str(input.remarks)
  if (input.status !== undefined) f.status = str(input.status)
  if (input.schedule !== undefined) f.schedule = date(input.schedule + '-01', MONTH_FORMAT)
  if (input.id !== undefined) f.id = str(input.id)
  return f
}
function rowRequests(sheetId: number, layout: SuggestionLayout, row0: number, fields: Fields) {
  return Object.entries(fields).map(([c, cell]) => setCell(sheetId, row0, layout[c as SuggestionColumn], cell!))
}
/** One appended row, cells placed by column (Google appends after the last row with data, atomically). */
function appendRow(sheetId: number, layout: SuggestionLayout, fields: Fields) {
  const width = Math.max(...Object.keys(fields).map((c) => layout[c as SuggestionColumn])) + 1
  const values: CellData[] = Array.from({ length: width }, () => ({}))
  for (const [c, cell] of Object.entries(fields)) values[layout[c as SuggestionColumn]] = cell!
  return { appendCells: { sheetId, rows: [{ values }], fields: 'userEnteredValue,userEnteredFormat.numberFormat' } }
}

async function reread(config: SheetsConfig, title: string) {
  const { values, links } = await readGrid(config, title)
  return parseSuggestions(values, links).suggestions
}

export class SuggestionError extends Error {
  status: number
  extra: object
  constructor(message: string, status = 400, extra: object = {}) {
    super(message)
    this.status = status
    this.extra = extra
  }
}

/**
 * Adds a suggestion at the end of the tab. Refuses an active suggestion of the same song unless
 * the person confirmed it is a different song (`distinct`); a song already in the SongList is
 * accepted as a reintroduction suggestion.
 */
export async function createSuggestion(config: SheetsConfig, input: SuggestionInput, opts: { today: string; distinct?: boolean; songTitles: readonly string[] }): Promise<Suggestion> {
  const t = await tabs(config)
  const { values, links } = await readGrid(config, t.suggestions.title)
  const existing = parseSuggestions(values, links).suggestions
  const dup = findDuplicates(input.title, input.author, opts.songTitles, existing)
  const active = dup.suggestions.filter((s) => !s.schedule && s.status !== 'Finalized' && s.status !== 'Introduced')
  if (active.length && !opts.distinct) throw new SuggestionError('This song has already been suggested.', 409, { duplicate: active[0] })
  const { layout, requests } = withColumns(values, t.suggestions.sheetId)
  const id = newRecordId(() => Math.random())
  requests.push(appendRow(t.suggestions.sheetId, layout, cellsFor({ ...input, suggestedAt: opts.today, status: 'Pending', id })))
  await batch(config, requests)
  const saved = (await reread(config, t.suggestions.title)).find((s) => s.id === id)
  if (!saved || titleKey(saved.title) !== titleKey(input.title)) throw new SuggestionError('The suggestion could not be confirmed in Google Sheets. Refresh and check before trying again.', 502)
  return saved
}

/** Finds a record by Record ID, else by its row and title together (rows written before IDs). */
export function locate(list: readonly Suggestion[], ref: { id?: string | null; row?: number; title?: string }): Suggestion | null {
  if (ref.id) return list.find((s) => s.id === ref.id) ?? null
  const key = titleKey(ref.title ?? '')
  return list.find((s) => s.row === ref.row && titleKey(s.title) === key) ?? null
}

export const EDITABLE_STATUSES: StoredStatus[] = ['Pending', 'Deferred', 'Withdrawn', 'Introduced']

export async function updateSuggestion(config: SheetsConfig, ref: { id?: string | null; row?: number; title?: string }, patch: Partial<SuggestionInput> & { status?: StoredStatus }, songTitles: readonly string[] = []): Promise<Suggestion> {
  const t = await tabs(config)
  const { values, links } = await readGrid(config, t.suggestions.title)
  const list = parseSuggestions(values, links).suggestions
  const target = locate(list, ref)
  if (!target) throw new SuggestionError('This suggestion changed in Google Sheets. Refresh and try again.', 409)
  if (patch.title && titleKey(patch.title) !== titleKey(target.title)) {
    const dup = findDuplicates(patch.title, patch.author ?? target.author, songTitles, list, target).suggestions.filter((s) => !s.schedule && s.status !== 'Withdrawn')
    if (dup.length) throw new SuggestionError('Another suggestion already has this title.', 409, { duplicate: dup[0] })
  }
  const { layout, requests } = withColumns(values, t.suggestions.sheetId)
  const id = target.id ?? newRecordId()
  const fields = cellsFor({ ...patch, ...(target.id ? {} : { id }) })
  requests.push(...rowRequests(t.suggestions.sheetId, layout, target.row - 1, fields))
  await batch(config, requests)
  const saved = (await reread(config, t.suggestions.title)).find((s) => s.id === id)
  if (!saved) throw new SuggestionError('The change could not be confirmed in Google Sheets. Refresh and check.', 502)
  return saved
}

// ---------------------------------------------------------------- finalized CPP registration
/** Serializes SongList appends across servers and remembers what each CPP slot registered. */
export interface RegistrationLock {
  claim(date: string, slot: string, title: string, key: string, mode: 'new' | 'reintroduced'): Promise<{ state: 'claimed' | 'done' | 'busy'; status?: RegistrationStatus; detail?: string | null }>
  finish(date: string, slot: string, status: RegistrationStatus, detail: string | null, row: number | null): Promise<void>
}

/** The database lock (cpp_registration_claim / _finish), with the server's secret key. */
export function databaseLock(env: NodeJS.ProcessEnv = process.env): RegistrationLock | null {
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL)?.replace(/\/$/, '')
  const key = env.SUPABASE_SECRET_KEY
  if (!url || !key) return null
  const rpc = async (name: string, args: object) => {
    const headers: Record<string, string> = { apikey: key, 'content-type': 'application/json' }
    if (key.startsWith('eyJ')) headers.authorization = `Bearer ${key}`
    const res = await fetch(`${url}/rest/v1/rpc/${name}`, { method: 'POST', headers, body: JSON.stringify(args), signal: AbortSignal.timeout(5000) })
    if (!res.ok) throw new Error(`Registration record unavailable (${res.status}).`)
    return res.json()
  }
  return {
    claim: (d, slot, title, k, mode) => rpc('cpp_registration_claim', { p_date: d, p_slot: slot, p_title: title, p_key: k, p_mode: mode }),
    finish: async (d, slot, status, detail, row) => void (await rpc('cpp_registration_finish', { p_date: d, p_slot: slot, p_status: status, p_detail: detail, p_row: row })),
  }
}

/** A lock for one process (tests, and a server without the database configured). */
export function memoryLock(): RegistrationLock & { rows: Map<string, { title: string; key: string; status: RegistrationStatus; at: number }> } {
  const rows = new Map<string, { title: string; key: string; status: RegistrationStatus; at: number }>()
  return {
    rows,
    async claim(d, slot, title, key, mode) {
      const id = `${d}|${slot}`
      const mine = rows.get(id)
      if (mine && mine.key === key && ['registered', 'listed', 'reintroduced'].includes(mine.status)) return { state: 'done', status: mine.status }
      if (mode === 'reintroduced') {
        rows.set(id, { title, key, status: 'reintroduced', at: Date.now() })
        return { state: 'done', status: 'reintroduced' }
      }
      const elsewhere = [...rows.entries()].find(([k, r]) => k !== id && r.key === key && r.status === 'registered')
      if (elsewhere) {
        rows.set(id, { title, key, status: 'listed', at: Date.now() })
        return { state: 'done', status: 'listed', detail: `Registered for ${elsewhere[0].split('|')[0]}` }
      }
      if ([...rows.entries()].some(([k, r]) => k !== id && r.status === 'appending' && Date.now() - r.at < 90_000)) return { state: 'busy' }
      rows.set(id, { title, key, status: 'appending', at: Date.now() })
      return { state: 'claimed' }
    },
    async finish(d, slot, status) {
      const r = rows.get(`${d}|${slot}`)
      if (r) rows.set(`${d}|${slot}`, { ...r, status, at: Date.now() })
    },
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** The SongList's header columns, including the ones the Last Sung workflow does not use. */
function songListColumns(values: unknown[][]) {
  const layout = findLayout(values)
  const header = values[layout.headerRow] ?? []
  const col = (label: string) => header.findIndex((c) => sameHeader(c, label))
  return { ...layout, author: col(COLUMNS.author), theme: col(COLUMNS.theme), remarks: col('Remarks') }
}

/**
 * Registers a finalized CPP liturgy's songs. New songs not yet in the SongList get one row each
 * (title in capitals as the sheet keeps them, Last Sung = the service date, Words & Music By,
 * Theme and Remarks from the suggestion); songs already listed under any capitalization are left
 * alone. Matching suggestions are marked Finalized with the CPP month. Safe to repeat: a slot
 * that was registered is not registered again, and the SongList is checked again under the lock.
 */
export async function registerSongs(config: SheetsConfig, lock: RegistrationLock, serviceDate: string, songs: RegisterSong[], ids: Partial<Record<string, string>> = {}): Promise<RegistrationResult[]> {
  const t = await tabs(config)
  const results: RegistrationResult[] = []
  const grid = await readGrid(config, t.suggestions.title)
  let suggestions = parseSuggestions(grid.values, grid.links).suggestions
  const findSuggestion = (song: RegisterSong) =>
    locate(suggestions, { id: ids[song.slot] }) ??
    suggestions.find((s) => titleKey(s.title) === titleKey(song.title) && !s.schedule && s.status !== 'Withdrawn' && s.status !== 'Finalized') ??
    suggestions.find((s) => titleKey(s.title) === titleKey(song.title) && s.schedule === serviceDate.slice(0, 7))

  for (const song of songs) {
    const key = titleKey(song.title)
    let claim = await lock.claim(serviceDate, song.slot, song.title, key, song.mode)
    for (let i = 0; claim.state === 'busy' && i < 4; i++) {
      await sleep(1500)
      claim = await lock.claim(serviceDate, song.slot, song.title, key, song.mode)
    }
    if (claim.state === 'busy') {
      results.push({ slot: song.slot, title: song.title, status: 'pending', detail: 'Another registration is in progress. Retry in a moment.' })
      continue
    }
    if (claim.state === 'done') {
      results.push({ slot: song.slot, title: song.title, status: claim.status ?? 'listed', detail: claim.detail ?? null })
      continue
    }
    try {
      const values = (await readGrid(config, t.songList.title)).values
      const cols = songListColumns(values)
      const titles: { row0: number; title: string }[] = []
      for (let r = cols.headerRow + 1; r < values.length; r++) {
        const v = String(values[r]?.[cols.title] ?? '').trim()
        if (v) titles.push({ row0: r, title: v })
      }
      const listed = titles.find((x) => titleKey(x.title) === key)
      if (listed) {
        await lock.finish(serviceDate, song.slot, 'listed', `Already in the SongList as ${listed.title}`, listed.row0 + 1)
        results.push({ slot: song.slot, title: song.title, status: 'listed', detail: `Already in the SongList as ${listed.title}` })
        continue
      }
      const meta = findSuggestion(song)
      const row0 = (titles.at(-1)?.row0 ?? cols.headerRow) + 1
      const cells: [number, CellData][] = [[cols.title, str(song.title.toUpperCase())], [cols.lastSung, { userEnteredValue: { numberValue: isoToSerial(serviceDate) } }]]
      if (meta?.author && cols.author >= 0) cells.push([cols.author, str(meta.author)])
      if (meta?.themes.length && cols.theme >= 0) cells.push([cols.theme, str(meta.themes.join(', '))])
      if (meta?.remarks && cols.remarks >= 0) cells.push([cols.remarks, str(meta.remarks)])
      const requests: object[] = []
      if (row0 < t.songList.endRow) {
        // An empty row inside the table: take the row above's formatting (date format, fonts), then the values.
        requests.push({ copyPaste: { source: { sheetId: t.songList.sheetId, startRowIndex: row0 - 1, endRowIndex: row0, startColumnIndex: t.songList.startCol, endColumnIndex: t.songList.endCol }, destination: { sheetId: t.songList.sheetId, startRowIndex: row0, endRowIndex: row0 + 1, startColumnIndex: t.songList.startCol, endColumnIndex: t.songList.endCol }, pasteType: 'PASTE_FORMAT' } })
        for (const [c, cell] of cells) requests.push(setCell(t.songList.sheetId, row0, c, cell))
      } else {
        const width = Math.max(...cells.map(([c]) => c)) + 1
        const row: CellData[] = Array.from({ length: width }, () => ({}))
        for (const [c, cell] of cells) row[c] = cell
        requests.push({ appendCells: { ...(t.songList.tableId ? { tableId: t.songList.tableId } : { sheetId: t.songList.sheetId }), rows: [{ values: row }], fields: 'userEnteredValue' } })
      }
      await batch(config, requests)
      const after = (await readGrid(config, t.songList.title)).values
      const at = after.findIndex((r, i) => i > cols.headerRow && titleKey(String(r?.[cols.title] ?? '')) === key)
      if (at < 0) throw new Error('The new SongList row could not be confirmed.')
      await lock.finish(serviceDate, song.slot, 'registered', null, at + 1)
      results.push({ slot: song.slot, title: song.title, status: 'registered', detail: null })
    } catch (error) {
      const detail = (error as Error).message.slice(0, 300)
      await lock.finish(serviceDate, song.slot, 'failed', detail, null).catch(() => {})
      results.push({ slot: song.slot, title: song.title, status: 'failed', detail })
    }
  }

  // Suggestion records: mark the songs Finalized for this CPP month (history is never removed).
  try {
    const fresh = await readGrid(config, t.suggestions.title)
    suggestions = parseSuggestions(fresh.values, fresh.links).suggestions
    const { layout, requests } = withColumns(fresh.values, t.suggestions.sheetId)
    const month = serviceDate.slice(0, 7)
    let changed = false
    for (const song of songs) {
      const result = results.find((r) => r.slot === song.slot)
      if (!result || result.status === 'failed' || result.status === 'pending') continue
      const target = findSuggestion(song)
      if (target) {
        if (target.status === 'Finalized' && target.schedule === month) continue
        requests.push(...rowRequests(t.suggestions.sheetId, layout, target.row - 1, cellsFor({ status: 'Finalized', ...(target.schedule ? {} : { schedule: month }), ...(target.id ? {} : { id: newRecordId() }) })))
        changed = true
      } else if (song.mode === 'new') {
        requests.push(appendRow(t.suggestions.sheetId, layout, cellsFor({ title: song.title, schedule: month, status: 'Finalized', remarks: 'Added from Liturgy Planning', id: newRecordId() })))
        changed = true
      }
    }
    if (changed) await batch(config, requests)
  } catch {
    for (const r of results) if (r.status === 'registered' || r.status === 'listed') r.detail = (r.detail ? r.detail + '. ' : '') + 'The suggestion record could not be updated; refresh Song Suggestion.'
  }
  return results
}

