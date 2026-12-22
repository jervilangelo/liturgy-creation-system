import { describe, expect, it } from 'vitest'
import { planSchedule, serial, type Grid, type SavedService } from './schedule.js'
import { GUEST_PREACHER } from '../src/config/assignments.js'

const labels: Record<number, string> = {
  6: 'Preacher',
  7: 'Sermon Text',
  8: 'Service Leader',
  9: 'Scripture/Creed Reader',
  10: 'Scripture/Creed',
  13: 'Devotion CPP',
  14: 'Leader',
  37: 'Call to Worship',
  38: 'Scripture Reading',
  40: 'Preparatory',
  41: 'Congregational 1',
  42: 'Congregational 2',
  43: 'Congregational 3 (Confession)',
  44: 'Congregational 4 (Thanksgiving)',
  45: 'Congregational 5 (Before Sermon)',
  46: 'Congregational 6 (Response)',
  47: 'Introduced New Song 1 (CPP)',
  48: 'Introduced New Song 2 (CPP)',
}
const text = (stringValue: string) => ({ effectiveValue: { stringValue }, userEnteredValue: { stringValue } })
function fixture(...headers: (string | number)[]): Grid {
  const rowData = Array.from({ length: 48 }, () => ({
    values: Array.from({ length: 3 + headers.length }, () => ({})),
  }))
  for (const [row, title] of Object.entries(labels)) rowData[+row - 1].values[+row < 37 ? 1 : 0] = text(title)
  for (const [row, title] of Object.entries({ 6: 'Service', 13: 'CPP', 14: 'Music Team', 39: 'Songs' }))
    rowData[+row - 1].values[0] = text(title)
  rowData[1].values = [
    {},
    text('Details'),
    text('Link'),
    ...headers.map((h) =>
      typeof h === 'number'
        ? { effectiveValue: { numberValue: h }, userEnteredValue: { formulaValue: '=D2+7' } }
        : text(h),
    ),
  ]
  return {
    properties: { sheetId: 4, gridProperties: { columnCount: headers.length + 3 } },
    data: [{ rowData, columnMetadata: rowData[1].values.map(() => ({ pixelSize: 193 })) }],
  }
}
const saved: SavedService = {
  version: 5,
  service_date: '2027-01-03',
  template_id: 'regular',
  assignments: {
    preacher: GUEST_PREACHER,
    guestPreacher: "Rev. A. O'Neil",
    musicLead: 'Bro. A.',
    serviceLeader: 'Deacon B.',
    scriptureReader: 'Bro. C.',
    creed: 'Test Creed',
    exhortation: 'Deacon D.',
  },
  passages: {
    sermon: 'Luke 2',
    scriptureReading: 'Isaiah 9',
    congregationalReading: 'Psalm 51',
    callToWorship: 'Psalm 95',
  },
  songs: Object.fromEntries(
    ['song1', 'song2', 'song3', 'song4', 'song5', 'song6', 'song7', 'cppSong1', 'cppSong2'].map((k) => [
      k,
      '=' + k,
    ]),
  ),
}
const run = (grid: Grid, overrides: Partial<SavedService> = {}) => planSchedule(grid, { ...saved, ...overrides })
function changes(grid: Grid, overrides: Partial<SavedService> = {}) {
  const rows = new Map<number, unknown>()
  for (const op of run(grid, overrides).requests) {
    if (!('updateCells' in op)) continue
    const update = op.updateCells as {
      range: { startRowIndex: number }
      rows: { values: { userEnteredValue: unknown }[] }[]
    }
    rows.set(update.range.startRowIndex + 1, update.rows[0].values[0].userEnteredValue)
  }
  return rows
}
describe('Revised schedule', () => {
  it('uses literal full saved values and only active fields', () => {
    const g = fixture('December 27, 2026', serial(saved.service_date))
    const rows = changes(g)
    expect([...rows.keys()]).toEqual([6, 7, 8, 9, 10, 14, 37, 38, 40, 41, 42, 43, 44, 45, 46])
    expect(rows.get(6)).toEqual({ stringValue: "Rev. A. O'Neil" })
    expect(rows.get(8)).toEqual({ stringValue: 'Deacon B.' })
    expect(rows.get(40)).toEqual({ stringValue: '=song1' })
    expect(rows.get(10)).toEqual({ stringValue: 'Psalm 51' })
    // Communion Sundays have a Scripture Reading again: its own row (38), apart from row 10.
    expect(changes(g, { template_id: 'communion' }).has(38)).toBe(true)
    expect(changes(g, { template_id: 'communion' }).get(10)).toEqual({ stringValue: 'Psalm 51' })
    expect(changes(g, { template_id: 'creed' }).get(10)).toEqual({ stringValue: 'Test Creed' })
    expect([...changes(g, { template_id: 'cpp' }).keys()]).toEqual(Object.keys(labels).map(Number))
  })
  it('resolves only the confirmed January sequence without changing headers', () => {
    const grid = fixture('12/27/2026', ...[3, 10, 17, 24, 31].map((d) => '1/' + d + '/2026'))
    expect(run(grid).col).toBe(4)
    expect(changes(grid).has(2)).toBe(false)
    expect(() => run(grid, { service_date: '2026-01-03' })).toThrow()
  })
  it.each([
    ['2027-01-03', '2027-01-03'],
    ['2026-12-27', '2026-01-03'],
    ['2027-02-29', 'Jan 3'],
    ['January 3', '2027-01-10'],
  ])('rejects invalid headers %s %s', (a, b) => {
    expect(() => run(fixture(a, b))).toThrow()
  })
  it('inserts chronologically or reuses a blank without copying content', () => {
    const g = fixture('2026-12-27', '2027-01-10')
    const { col, requests } = run(g)
    expect(col).toBe(4)
    expect(requests[0]).toHaveProperty('insertDimension')
    expect(JSON.stringify(requests)).not.toContain('PASTE_NORMAL')
    expect(JSON.stringify(requests)).toContain('PASTE_DATA_VALIDATION')
    expect(JSON.stringify(requests)).toContain('PASTE_CONDITIONAL_FORMATTING')
    expect(changes(g).get(2)).toEqual({ numberValue: serial(saved.service_date) })
    g.data[0].rowData[1].values![4] = {}
    expect(run(g).requests[0]).toHaveProperty('copyPaste')
    expect(run(fixture('2026-12-27')).requests[0]).toHaveProperty('appendDimension')
  })
  it('guards labels, formulas, links and merged targets', () => {
    const g = fixture(saved.service_date)
    const cells = g.data[0].rowData[5].values!
    cells[3] = { userEnteredValue: { formulaValue: '=A1' } }
    expect(() => run(g)).toThrow()
    cells[3] = { hyperlink: 'https://example.com' }
    expect(() => run(g)).toThrow()
    cells[3] = {}
    g.merges = [{ startColumnIndex: 3, endColumnIndex: 5, startRowIndex: 5, endRowIndex: 6 }]
    expect(() => run(g)).toThrow()
    g.merges = []
    cells[1] = text('Wrong label')
    expect(() => run(g)).toThrow()
  })
  it('clears only explicit blanks and skips identical values', () => {
    const g = fixture(saved.service_date)
    g.data[0].rowData[6].values![3] = text('Luke 2')
    expect(changes(g).has(7)).toBe(false)
    expect(changes(g, { passages: { ...saved.passages, sermon: '' } }).get(7)).toEqual({})
    expect(() => run(g, { passages: {} })).toThrow()
  })
})
