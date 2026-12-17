import { randomUUID } from 'node:crypto'
import { sheetsFetch, type SheetsConfig } from './googleSheets.js'
import { planSchedule, ScheduleError, type Grid, type SavedService } from './schedule.js'

const lockName = 'ECCM_LITURGY_SYNC'
const busy = () => new ScheduleError('The schedule is busy. Retry shortly.')
const changed = () => new ScheduleError('The saved version or schedule changed. Retry with the latest version.')
const fields =
  'sheets(properties(sheetId,title,gridProperties(columnCount)),merges,data(columnMetadata(pixelSize),rowData(values(userEnteredValue,effectiveValue,hyperlink,textFormatRuns,note,userEnteredFormat(numberFormat)))))'

export async function syncSchedule(config: SheetsConfig, latest: () => Promise<SavedService>, expected: number) {
  const request = <T>(path: string, init?: RequestInit) =>
    sheetsFetch<T>(config, path, { ...init, signal: AbortSignal.timeout(12000) })
  const batch = (requests: object[]) =>
    request(':batchUpdate', { method: 'POST', body: JSON.stringify({ requests }) })
  const grid = async (verification = false) => {
    const result = await request<{ sheets: Grid[] }>(
      '?ranges=Revised' + (verification ? '!1:48' : '') + '&fields=' + fields,
    )
    return result.sheets[0]
  }
  const saved = await latest()
  if (saved.version < expected) throw changed()
  const meta = await request<{
    properties: { locale: string }
    sheets: { properties: { title: string; sheetId: number } }[]
    namedRanges?: { name: string; namedRangeId: string }[]
  }>('?fields=properties(locale),sheets(properties(sheetId,title)),namedRanges(name,namedRangeId)')
  const sheet = meta.sheets.find((s) => s.properties.title === 'Revised')
  if (!sheet) throw new ScheduleError('Revised worksheet missing.')
  if (meta.properties.locale !== 'en_US') throw new ScheduleError('Check the schedule date locale.')
  const sheetId = sheet.properties.sheetId
  // A unique workbook name serializes writers across serverless instances. The owner ID
  // is deleted in the same atomic batch as the edits, so an expired owner cannot commit.
  const lock = meta.namedRanges?.find((n) => n.name.toUpperCase() === lockName)
  const acquire: object[] = []
  if (lock) {
    const match = /^eccm_(\d{13})_[a-f0-9]{32}$/.exec(lock.namedRangeId)
    if (!match || Date.now() - Number(match[1]) < 90000) throw busy()
    acquire.push({ deleteNamedRange: { namedRangeId: lock.namedRangeId } })
  }
  const namedRangeId = 'eccm_' + Date.now() + '_' + randomUUID().replaceAll('-', '')
  const release = { deleteNamedRange: { namedRangeId } }
  const range = { sheetId, startRowIndex: 1, endRowIndex: 2, startColumnIndex: 1, endColumnIndex: 2 }
  acquire.push({ addNamedRange: { namedRange: { namedRangeId, name: lockName, range } } })
  try {
    await batch(acquire)
  } catch (error) {
    if ((error as Error).message.endsWith('(400)')) throw busy()
    throw error
  }
  let held = true
  try {
    const before = await grid()
    if (before.properties.sheetId !== sheetId) throw changed()
    const plan = planSchedule(before, saved)
    const [current, headers] = await Promise.all([
      latest(),
      request<{ sheets: Grid[] }>(
        '?ranges=Revised!2:2&fields=sheets(properties(sheetId),data(rowData(values(effectiveValue))))',
      ),
    ])
    const dates = (sheet: Grid, row: number) =>
      JSON.stringify(sheet.data[0].rowData[row]?.values?.flatMap((v,i) => v.effectiveValue ? [[i,v.effectiveValue]] : []))
    if (
      current.version !== saved.version ||
      headers.sheets[0].properties.sheetId !== sheetId ||
      dates(headers.sheets[0], 0) !== dates(before, 1)
    )
      throw changed()
    await batch([...plan.requests, release])
    held = false
    const after = await grid(true)
    if (
      after.properties.sheetId !== sheetId ||
      planSchedule(after, saved).requests.length ||
      (await latest()).version !== saved.version
    )
      throw changed()
    return saved.version
  } finally {
    if (held) await batch([release]).catch(() => {})
  }
}
