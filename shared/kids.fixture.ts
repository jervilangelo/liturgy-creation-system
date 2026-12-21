/**
 * Test support only: a small in-memory Google Sheets that applies the batchUpdate requests the
 * Kids Ministry planner emits (insert, delete and move rows, update cells, merge) the way Sheets
 * does, including moving formula references, and a synthetic curriculum with the live sheet's
 * shape (formula date chains, NO CLASS rows, a text holiday range, a duplicate date, volumes).
 * Names and links are invented.
 */
import { isoToSerial, serialToIso, type Cell, type GridRow } from './kids'

export class FakeSheet {
  grid: GridRow[]
  merges: object[] = []
  constructor(grid: GridRow[]) {
    this.grid = structuredClone(grid)
    this.recalc()
  }

  apply(requests: object[]) {
    const before = structuredClone(this.grid)
    try {
      for (const r of requests as Record<string, any>[]) {
        if (r.insertDimension) this.insert(r.insertDimension.range.startIndex, r.insertDimension.inheritFromBefore)
        else if (r.deleteDimension) this.remove(r.deleteDimension.range.startIndex)
        else if (r.moveDimension) this.move(r.moveDimension.source.startIndex, r.moveDimension.destinationIndex)
        else if (r.updateCells) this.update(r.updateCells)
        else if (r.mergeCells) this.merges.push(r.mergeCells.range)
        else throw new Error('Unsupported request ' + Object.keys(r)[0])
      }
      this.recalc()
    } catch (e) {
      this.grid = before // batchUpdate is all or nothing
      throw e
    }
  }

  private remap(map: (row: number) => number | null) {
    for (const row of this.grid)
      for (const cell of row.values ?? []) {
        const f = cell.userEnteredValue?.formulaValue
        if (f) cell.userEnteredValue = { formulaValue: f.replace(/A(\d+)/g, (_, n) => { const to = map(Number(n)); return to === null ? '#REF!' : 'A' + to }) }
      }
  }
  private insert(index: number, inherit: boolean) {
    this.remap((n) => (n > index ? n + 1 : n))
    const source = this.grid[inherit ? index - 1 : index]
    const values = (source?.values ?? []).map((c) => (c.userEnteredFormat ? { userEnteredFormat: structuredClone(c.userEnteredFormat) } : {}))
    this.grid.splice(index, 0, { values })
  }
  private remove(index: number) {
    this.remap((n) => (n === index + 1 ? null : n > index + 1 ? n - 1 : n))
    this.grid.splice(index, 1)
  }
  private move(from: number, destination: number) {
    const order = this.grid.map((_, i) => i)
    const [row] = order.splice(from, 1)
    order.splice(destination > from ? destination - 1 : destination, 0, row)
    const newIndex = new Map(order.map((old, i) => [old, i]))
    this.remap((n) => (newIndex.get(n - 1) ?? n - 1) + 1)
    this.grid = order.map((i) => this.grid[i])
  }
  private update(u: { range: { startRowIndex: number; startColumnIndex: number }; rows: { values: Cell[] }[]; fields: string }) {
    const row = (this.grid[u.range.startRowIndex] ??= { values: [] })
    row.values ??= []
    const cell = (row.values[u.range.startColumnIndex] ??= {})
    const next = u.rows[0].values[0]
    for (const field of u.fields.split(',')) {
      if (field === 'userEnteredValue') cell.userEnteredValue = next.userEnteredValue
      else if (field === 'textFormatRuns') cell.textFormatRuns = next.textFormatRuns
      else if (field === 'chipRuns') cell.chipRuns = next.chipRuns
      else if (field === 'userEnteredFormat.numberFormat') cell.userEnteredFormat = { ...cell.userEnteredFormat, numberFormat: next.userEnteredFormat?.numberFormat }
      else throw new Error('Unsupported field ' + field)
    }
    if (!cell.userEnteredValue) {
      delete cell.userEnteredValue
      delete cell.textFormatRuns
      delete cell.chipRuns
    }
  }
  /** Effective and formatted values; formulas are only ever =A{n}+{days}. */
  recalc() {
    const value = (i: number, seen = new Set<number>()): number | null => {
      const c = this.grid[i]?.values?.[0]
      const u = c?.userEnteredValue
      if (typeof u?.numberValue === 'number') return u.numberValue
      const m = /^=A(\d+)\+(\d+)$/.exec(u?.formulaValue ?? '')
      if (!m || seen.has(i)) return null
      seen.add(i)
      const base = value(Number(m[1]) - 1, seen)
      return base === null ? (this.grid[Number(m[1]) - 1]?.values?.[0]?.userEnteredValue ? null : Number(m[2])) : base + Number(m[2])
    }
    this.grid.forEach((row, i) =>
      (row.values ?? []).forEach((c, j) => {
        const u = c.userEnteredValue
        if (j === 0 && (u?.formulaValue || typeof u?.numberValue === 'number')) {
          const n = value(i)
          c.effectiveValue = n === null ? { stringValue: '#REF!' } : { numberValue: n }
          c.formattedValue = n === null ? '#REF!' : new Date(serialToIso(n) + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric' })
        } else if (c.chipRuns?.length) {
          // A chip cell shows its chips' titles, not the placeholder text.
        } else if (u?.stringValue !== undefined) {
          c.effectiveValue = { stringValue: u.stringValue }
          c.formattedValue = u.stringValue
        } else if (typeof u?.numberValue === 'number') {
          c.effectiveValue = { numberValue: u.numberValue }
          c.formattedValue = String(u.numberValue)
        } else if (!u) {
          delete c.effectiveValue
          delete c.formattedValue
        }
      }),
    )
  }
  /** Column A as dates or text, for assertions. */
  column(): string[] {
    return this.grid.map((r) => {
      const c = r.values?.[0]
      const n = c?.effectiveValue?.numberValue
      return typeof n === 'number' ? serialToIso(n) : (c?.formattedValue ?? '')
    })
  }
}

const DATE = { numberFormat: { type: 'DATE', pattern: 'mmmm d, yyyy' } }
const s = (v: string): Cell => ({ userEnteredValue: { stringValue: v } })
const date = (iso: string): Cell => ({ userEnteredValue: { numberValue: isoToSerial(iso) }, userEnteredFormat: DATE })
const chain = (row: number): Cell => ({ userEnteredValue: { formulaValue: `=A${row}+7` }, userEnteredFormat: DATE })
const chip = (label: string, uri: string): Cell => ({ formattedValue: label, userEnteredValue: { stringValue: '@' }, chipRuns: [{ startIndex: 0, chip: { richLinkProperties: { uri, mimeType: 'application/vnd.google-apps.kix' } } }] })
const header = (): GridRow => ({ values: ["Date", "Q#", "Title", "Teacher", "Assistant/s", "Lesson Plan Link", "Teacher's Guide"].map(s) })
const lesson = (a: Cell, n: number, teacher = '', assistants = '', plan = true): GridRow => ({
  values: [a, s(String(n)), s(`Tanong ${n}?`), s(teacher), s(assistants), plan ? chip(`Lesson ${n}`, `https://docs.google.com/document/d/plan-${n}/edit`) : {}, {}],
})

/**
 * Rows (1-based): 1 title; 2 Volume 2; 3 header; 4 L21 Sep 6; 5 L22 =A4+7; 6 NO CLASS =A5+7;
 * 7 L23 =A6+7; 8 Dec 6 carol; 9 text break; 10 L24 Jan 10 2027; 11–14 L25–28 chained;
 * 15 break Feb 14 =A14+7; 16 Part 3; 17 header; 18 L29 Feb 14 (duplicate date with row 15);
 * 19 L30 =A18+7; 20–22 L31–33 undated.
 */
export function fixtureGrid(): GridRow[] {
  return [
    { values: [s('THE NEW CITY CATECHISM CURRICULUM')] },
    { values: [s('Volume 2: Christ, Redemption, Grace'), {}, {}, {}, {}, {}, s('Sunday School Break: August')] },
    header(),
    { values: [...lesson(date('2026-09-06'), 21, 'Ana', 'Ben').values!, s('Playlist')] },
    lesson(chain(4), 22, 'Cora', 'Dan'),
    { values: [chain(5), s('NO CLASS (Conference)')] },
    lesson(chain(6), 23, 'Eli', 'Fe'),
    { values: [date('2026-12-06'), s('CAROL SUNDAY (Kids\u2019 performance)')] },
    { values: [s('December-January 3, 2027'), s("NO CLASS (CHRISTMAS & NEW YEAR'S BREAK)")] },
    lesson(date('2027-01-10'), 24, 'Gil', 'Hana'),
    lesson(chain(10), 25, 'Ivy', 'Jo'),
    lesson(chain(11), 26, 'Kai', 'Lea'),
    lesson(chain(12), 27, 'Mio', 'Ned'),
    lesson(chain(13), 28, 'Oli', 'Pia'),
    { values: [chain(14), s('Break/Team Meeting')] },
    { values: [s('Part 3: Spirit, Restoration, Growing in Grace')] },
    header(),
    lesson(date('2027-02-14'), 29, 'Quin', 'Rae'),
    lesson(chain(18), 30, '', ''),
    lesson({}, 31, '', '', false),
    lesson({}, 32, '', '', false),
    lesson({}, 33, '', '', false),
  ]
}
