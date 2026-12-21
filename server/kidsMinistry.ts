import { KIDS_LIVE_SPREADSHEET, KIDS_SHEETS, type GridRow } from '../shared/kids.js'
import { sheetsConfig, sheetsFetch, type SheetsConfig } from './googleSheets.js'

/**
 * Server side of the Kids Ministry module: reads the "- NCC Schedule -" workbook and sends the
 * planner's batchUpdate. Uses the same service account and keyless sign-in as the other sheets.
 */

export interface KidsConfig {
  config: SheetsConfig
  spreadsheetId: string
  writable: boolean
  readOnly?: string
}

/** The workbook and whether this deployment may change it. Only production writes to the live sheet. */
export function kidsConfig(request: Request, env: NodeJS.ProcessEnv = process.env): KidsConfig | { error: string } {
  const id = env.KIDS_MINISTRY_SPREADSHEET_ID?.trim()
  if (!id || !/^[-\w]{20,120}$/.test(id)) return { error: 'The Kids Ministry spreadsheet is not configured.' }
  if (id === env.SONGLIST_SPREADSHEET_ID || id === env.MINISTRY_SCHEDULE_SPREADSHEET_ID) return { error: 'Check the Kids Ministry spreadsheet configuration.' }
  const config = sheetsConfig(request, env, id)
  if (!config) return { error: 'Google access is not configured on this server.' }
  const production = env.VERCEL_ENV === 'production'
  const live = id === KIDS_LIVE_SPREADSHEET
  if (production && !live) return { config, spreadsheetId: id, writable: false, readOnly: 'Production is not pointed at the live Kids Ministry spreadsheet, so changes are off.' }
  if (!production && live) return { config, spreadsheetId: id, writable: false, readOnly: 'This preview reads the live spreadsheet but cannot change it. Changes are enabled on the production site.' }
  return { config, spreadsheetId: id, writable: true }
}

const quote = (name: string) => `'${name.replace(/'/g, "''")}'`
const CELL_FIELDS =
  'userEnteredValue,effectiveValue,formattedValue,hyperlink,textFormatRuns(startIndex,format(link(uri))),chipRuns(startIndex,chip(richLinkProperties(uri,mimeType))),userEnteredFormat(numberFormat)'

export interface Workbook {
  sheets: Record<string, number>
  curriculum: GridRow[]
  tracker: GridRow[]
  fund: GridRow[]
  locale: string
}

type Got = { properties?: { locale?: string }; sheets?: { properties: { title: string; sheetId: number }; data?: { rowData?: GridRow[] }[] }[] }

export async function readWorkbook(k: KidsConfig, parts: ('curriculum' | 'tracker' | 'fund')[] = ['curriculum', 'tracker', 'fund']): Promise<Workbook> {
  const request = <T>(path: string) => sheetsFetch<T>(k.config, path, { signal: AbortSignal.timeout(15_000) })
  const meta = await request<Got>('?fields=' + encodeURIComponent('properties(locale),sheets(properties(sheetId,title))'))
  const sheets = Object.fromEntries((meta.sheets ?? []).map((s) => [s.properties.title, s.properties.sheetId]))
  for (const title of [KIDS_SHEETS.curriculum, KIDS_SHEETS.tracker, KIDS_SHEETS.fund]) {
    if (!(title in sheets)) throw new KidsError(`The “${title}” worksheet was not found in the Kids Ministry spreadsheet.`)
  }
  const ranges: Record<string, string> = {
    curriculum: `${quote(KIDS_SHEETS.curriculum)}!A1:H400`,
    tracker: `${quote(KIDS_SHEETS.tracker)}!A1:E1000`,
    fund: `${quote(KIDS_SHEETS.fund)}!A1:D20`,
  }
  const fields = `sheets(properties(title),data(rowData(values(${CELL_FIELDS},dataValidation))))`
  const query = parts.map((p) => 'ranges=' + encodeURIComponent(ranges[p])).join('&')
  const got = await request<Got>(`?${query}&fields=${encodeURIComponent(fields)}`)
  const grid = (title: string) => got.sheets?.find((s) => s.properties.title === title)?.data?.[0]?.rowData ?? []
  return {
    sheets,
    curriculum: grid(KIDS_SHEETS.curriculum),
    tracker: grid(KIDS_SHEETS.tracker),
    fund: grid(KIDS_SHEETS.fund),
    locale: meta.properties?.locale ?? '',
  }
}

/** One atomic batchUpdate: Google applies all of it or none of it. */
export async function batchUpdate(k: KidsConfig, requests: object[]) {
  if (!k.writable) throw new KidsError(k.readOnly ?? 'Changes are off.')
  await sheetsFetch(k.config, ':batchUpdate', { method: 'POST', body: JSON.stringify({ requests }), signal: AbortSignal.timeout(20_000) })
}

export class KidsError extends Error {}
