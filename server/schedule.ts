import { isoToSerial, serialToIso } from '../shared/songs.js'
import { TEMPLATES, templateFields, FIELDS } from '../src/config/templates.js'
import { GUEST_PREACHER } from '../src/config/assignments.js'
import type { FieldId, TemplateId } from '../src/types/liturgy.js'

export class ScheduleError extends Error {}

export interface SavedService {
  service_date: string
  version: number
  template_id: TemplateId
  assignments: Record<string, string>
  passages: Record<string, string>
  songs: Record<string, string>
}

const mapping: [number, string, FieldId][] = [
  [6, 'Preacher', 'preacher'],
  [7, 'Sermon Text', 'sermon'],
  [8, 'Service Leader', 'serviceLeader'],
  [9, 'Scripture/Creed Reader', 'scriptureReader'],
  [10, 'Scripture/Creed', 'congregationalReading'],
  [13, 'Devotion CPP', 'exhortation'],
  [14, 'Leader', 'musicLead'],
  [37, 'Call to Worship', 'callToWorship'],
  [38, 'Scripture Reading', 'scriptureReading'],
  [40, 'Preparatory', 'song1'],
  [41, 'Congregational 1', 'song2'],
  [42, 'Congregational 2', 'song3'],
  [43, 'Congregational 3 (Confession)', 'song4'],
  [44, 'Congregational 4 (Thanksgiving)', 'song5'],
  [45, 'Congregational 5 (Before Sermon)', 'song6'],
  [46, 'Congregational 6 (Response)', 'song7'],
  [47, 'Introduced New Song 1 (CPP)', 'cppSong1'],
  [48, 'Introduced New Song 2 (CPP)', 'cppSong2'],
]
const invalidDate = () =>
  new ScheduleError('Check the service dates in Revised row 2 for invalid, duplicate or out-of-order dates.')

// Manila calendar days, never local instants. Sheets serials count days since 1899-12-30.
export function serial(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < '1900-01-01') throw invalidDate()
  const day = isoToSerial(date)
  if (serialToIso(day) !== date) throw invalidDate()
  return day
}

type Value = { numberValue?: number; stringValue?: string; formulaValue?: string }
interface Cell {
  effectiveValue?: Value
  userEnteredValue?: Value
  hyperlink?: string
  textFormatRuns?: unknown[]
  note?: string
  userEnteredFormat?: { numberFormat?: { type: string; pattern: string } }
}
export interface Grid {
  properties: { sheetId: number; gridProperties: { columnCount: number } }
  merges?: { startRowIndex?: number; endRowIndex: number; startColumnIndex?: number; endColumnIndex: number }[]
  data: { rowData: { values?: Cell[] }[]; columnMetadata: { pixelSize?: number }[] }[]
}
function header(v: Value) {
  if (v.numberValue != null) {
    if (!Number.isInteger(v.numberValue) || v.numberValue < 2 || v.numberValue > 2958465) throw invalidDate()
    return v.numberValue
  }
  const s = v.stringValue?.trim() ?? ''
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s)
  const named = /^([a-z]+) (\d{1,2}),? (\d{4})$/i.exec(s)
  if (!us && !named) return serial(s)
  const month = us
    ? us[1]
    : [
        'january',
        'february',
        'march',
        'april',
        'may',
        'june',
        'july',
        'august',
        'september',
        'october',
        'november',
        'december',
      ].findIndex((m) => [m, m.slice(0, 3)].includes(named![1].toLowerCase())) + 1
  const [, , day, year] = (us ?? named)!
  return serial(year + '-' + String(month).padStart(2, '0') + '-' + day.padStart(2, '0'))
}

function locate(headers: Cell[], date: string) {
  const target = serial(date)
  const dates: { col: number; day: number }[] = []
  headers.forEach((cell, col) => {
    if (col < 3 || (!cell.userEnteredValue && !cell.effectiveValue)) return
    dates.push({ col, day: header(cell.effectiveValue ?? {}) })
  })
  if (!dates.length) throw invalidDate()
  // Confirmed exception in the original workbook. Never rewrite or guess other years.
  const dec = dates.findIndex((d) => d.day === serial('2026-12-27'))
  const jan = dates.slice(dec + 1, dec + 6)
  if (
    dec >= 0 &&
    jan.length === 5 &&
    jan.every((d, i) => d.col === dates[dec].col + i + 1 && d.day === serial('2026-01-03') + 7 * i)
  ) {
    if (
      date.startsWith('2026-01') ||
      (target > dates[dec].day && target < serial('2027-01-31') && (target - dates[dec].day) % 7 !== 0)
    )
      throw invalidDate()
    for (const d of jan) d.day += 365
  }
  if (dates.some((d, i) => i > 0 && d.day <= dates[i - 1].day)) throw invalidDate()
  const index = dates.findIndex((d) => d.day >= target)
  const next = dates[index]
  if (next?.day === target) return { col: next.col, source: null }
  const prev = index === -1 ? dates.at(-1) : dates[index - 1]
  return { col: (prev?.col ?? 2) + 1, source: (prev ?? next).col }
}

export function planSchedule(grid: Grid, service: SavedService) {
  const { sheetId, gridProperties } = grid.properties
  const { rowData, columnMetadata } = grid.data[0]
  const cell = (row: number, col: number) => rowData[row - 1]?.values?.[col] ?? {}
  const label = (row: number, col: number, text: string) => {
    if (cell(row, col).effectiveValue?.stringValue?.trim() !== text)
      throw new ScheduleError('Check the Revised worksheet label on row ' + row + '.')
  }
  label(2, 1, 'Details')
  label(2, 2, 'Link')
  label(6, 0, 'Service')
  label(13, 0, 'CPP')
  label(14, 0, 'Music Team')
  label(39, 0, 'Songs')
  const { col, source } = locate(rowData[1].values ?? [], service.service_date)
  const requests: object[] = []
  const range = (column: number, startRowIndex = 0, endRowIndex = 48) => ({
    sheetId,
    startRowIndex,
    endRowIndex,
    startColumnIndex: column,
    endColumnIndex: column + 1,
  })
  const dimensions = { sheetId, dimension: 'COLUMNS', startIndex: col, endIndex: col + 1 }
  const occupied = (v: Cell) => v.userEnteredValue || v.effectiveValue || v.note || v.hyperlink
  const insert =
    source !== null && (col >= gridProperties.columnCount || rowData.some((_, i) => occupied(cell(i + 1, col))))
  const checkTarget = (row: number) => {
    if (
      grid.merges?.some(
        (m) =>
          (m.startColumnIndex ?? 0) <= col &&
          m.endColumnIndex > col &&
          (m.startRowIndex ?? 0) < row &&
          m.endRowIndex >= row,
      )
    )
      throw new ScheduleError('Check merged cells on Revised row ' + row + '.')
    const v = cell(row, col)
    if (
      !insert &&
      (v.userEnteredValue?.formulaValue ||
        v.hyperlink ||
        v.textFormatRuns?.length ||
        (!v.userEnteredValue && v.effectiveValue))
    )
      throw new ScheduleError('Check the formula or link on Revised row ' + row + '.')
  }
  const write = (row: number, value: Value, format?: Cell['userEnteredFormat']) => {
    checkTarget(row)
    requests.push({
      updateCells: {
        range: range(col, row - 1, row),
        rows: [{ values: [{ userEnteredValue: value, userEnteredFormat: format }] }],
        fields: format ? 'userEnteredValue,userEnteredFormat.numberFormat' : 'userEnteredValue',
      },
    })
  }
  if (source !== null) {
    if (insert)
      requests.push(
        col === gridProperties.columnCount
          ? { appendDimension: { sheetId, dimension: 'COLUMNS', length: 1 } }
          : { insertDimension: { range: dimensions, inheritFromBefore: source < col } },
      )
    const from = source + (insert && source >= col ? 1 : 0)
    for (const pasteType of ['PASTE_FORMAT', 'PASTE_DATA_VALIDATION', 'PASTE_CONDITIONAL_FORMATTING']) {
      requests.push({ copyPaste: { source: range(from), destination: range(col), pasteType } })
    }
    const pixelSize = columnMetadata[source]?.pixelSize
    if (pixelSize)
      requests.push({
        updateDimensionProperties: { range: dimensions, properties: { pixelSize }, fields: 'pixelSize' },
      })
    const nf = cell(2, source).userEnteredFormat?.numberFormat
    write(
      2,
      { numberValue: serial(service.service_date) },
      { numberFormat: nf?.type === 'DATE' ? nf : { type: 'DATE', pattern: 'mmmm d' } },
    )
  }
  if (!Object.hasOwn(TEMPLATES, service.template_id)) throw new ScheduleError('Unknown saved template.')
  const active = templateFields(TEMPLATES[service.template_id])
  for (const [row, title, key] of mapping) {
    const field = row === 10 && active.includes('creed') ? 'creed' : key
    if (!active.includes(field)) continue
    label(row, row < 37 ? 1 : 0, title)
    const kind = FIELDS[field].kind
    const group = kind === 'song' ? service.songs : kind === 'text' ? service.passages : service.assignments
    if (!group || typeof group !== 'object' || Array.isArray(group))
      throw new ScheduleError('Incomplete saved record.')
    let value = group[field]
    if (field === 'preacher' && value === GUEST_PREACHER) value = group.guestPreacher
    // A missing key is not proof of an intentional clear.
    if (typeof value !== 'string' || value.length > 5000 || value.includes('\0'))
      throw new ScheduleError('Check the saved value for Revised row ' + row + '.')
    if (
      source === null &&
      (cell(row, col).effectiveValue?.stringValue === value ||
        (!value && !cell(row, col).effectiveValue && !cell(row, col).userEnteredValue))
    )
      continue
    write(row, value ? { stringValue: value } : {})
  }
  return { requests, col }
}
