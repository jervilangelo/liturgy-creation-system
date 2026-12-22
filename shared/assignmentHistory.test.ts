import { describe, expect, it } from 'vitest'
import { buildMatcher, computeProfile, computeStats, parseRevised, suggestMatch, toCsv, type SheetRow, type Volunteer } from './assignmentHistory'
import { isoToSerial } from './songs'

// The live Revised worksheet's structure with invented people: labels in column B, dates in row 2
// from column D, "Cancelled" in row 1, and the January columns written with the previous year.
const label = (b: string, a = '') => ({ values: [{ formattedValue: a }, { formattedValue: b }] })
function sheet(cols: { date: string | number; leader?: string; reader?: string; top?: string }[]): SheetRow[] {
  const rows: SheetRow[] = [label('3', '12/22/2026'), label('Details'), label('', 'Events'), label('Teacher', 'Foundations'), label('Topic'), label('Preacher', 'Service'), label('Sermon Text'), label('Service Leader'), label('Scripture/Creed Reader'), label('Scripture/Creed')]
  rows[1].values!.push({ formattedValue: 'Link' })
  for (const r of rows) while (r.values!.length < 3) r.values!.push({})
  for (const c of cols) {
    rows[0].values!.push({ formattedValue: c.top ?? '' })
    rows[1].values!.push(typeof c.date === 'number' ? { formattedValue: 'x', effectiveValue: { numberValue: c.date } } : { formattedValue: c.date, effectiveValue: { numberValue: isoToSerial(c.date) } })
    for (let r = 2; r < rows.length; r++) rows[r].values!.push({ formattedValue: r === 7 ? (c.leader ?? '') : r === 8 ? (c.reader ?? '') : '' })
  }
  return rows
}
const people: Volunteer[] = [
  { id: 'p1', name: 'Bro. Ada Reyes', active: true, order: 10, roles: [{ role: 'scripture_reader', active: true, from: null, until: null }], aliases: [{ id: 'a1', alias: 'Ada', normalized: 'ada' }] },
  { id: 'p2', name: 'Bro. Ben Cruz', active: true, order: 20, roles: [{ role: 'scripture_reader', active: true, from: null, until: null }, { role: 'service_leader', active: true, from: null, until: null }], aliases: [] },
  { id: 'p3', name: 'Ptr. Cy Lim', active: true, order: 30, roles: [{ role: 'service_leader', active: true, from: null, until: null }], aliases: [{ id: 'a2', alias: 'Ptr Cy', normalized: 'ptr cy' }] },
  { id: 'p4', name: 'Deacon Dan Uy', active: false, order: 40, roles: [{ role: 'service_leader', active: true, from: null, until: null }], aliases: [{ id: 'a3', alias: 'Dan', normalized: 'dan' }] },
  { id: 'p5', name: 'Bro. Eli Tan', active: true, order: 50, roles: [{ role: 'scripture_reader', active: true, from: '2026-12-01', until: null }], aliases: [] },
]
const cols = [
  { date: '2026-11-01', leader: 'Ptr Cy', reader: 'Ada' },
  { date: '2026-11-08', leader: 'Dan', reader: 'bro.  ben cruz' },
  { date: '2026-11-15', leader: 'Bro. Ben Cruz', reader: 'Ben' }, // same person, both roles, one Sunday
  { date: '2026-11-22', leader: 'ptr. cy', reader: 'TBA', top: 'Cancelled' },
  { date: '2026-11-29', leader: 'Mystery Guest', reader: '' },
  { date: '2026-12-27', leader: 'Ptr. Cy', reader: 'Ada' },
  ...[0, 1, 2, 3, 4].map((i) => ({ date: isoToSerial('2026-01-03') + 7 * i, leader: i === 0 ? 'Dan' : 'Ptr Cy', reader: i === 1 ? 'Ada / Ben' : 'Ada' })),
]
const TODAY = '2026-12-22'

describe('parseRevised', () => {
  const parsed = parseRevised(sheet(cols))
  it('reads dates, roles, cancellations and placeholders', () => {
    expect(parsed.services).toHaveLength(11)
    expect(parsed.services[0]).toEqual({ date: '2026-11-01', column: 'D', cancelled: false, cells: { scripture_reader: 'Ada', service_leader: 'Ptr Cy' } })
    expect(parsed.services[3]).toMatchObject({ date: '2026-11-22', cancelled: true })
    expect(parsed.services[4].cells.scripture_reader).toBeNull()
  })
  it('applies only the confirmed January exception', () => {
    expect(parsed.services.slice(6).map((s) => s.date)).toEqual(['2027-01-03', '2027-01-10', '2027-01-17', '2027-01-24', '2027-01-31'])
    const odd = parseRevised(sheet([{ date: '2026-03-01' }, { date: '2026-02-01' }, { date: '2026-03-08' }, { date: '2026-03-08' }]))
    expect(odd.services.map((s) => s.date)).toEqual(['2026-03-01', '2026-03-08'])
    expect(odd.issues.map((i) => i.kind)).toEqual(['out-of-order', 'duplicate-date'])
  })
  it('flags cells that may name two people', () => {
    expect(parsed.issues).toEqual([expect.objectContaining({ kind: 'multiple-names', value: 'Ada / Ben' })])
  })
  it('refuses a sheet whose labels moved', () => {
    const rows = sheet(cols)
    rows[7].values![1] = { formattedValue: 'Leader' }
    expect(() => parseRevised(rows)).toThrow(/Service Leader/)
  })
})

describe('matching', () => {
  it('matches exact names and confirmed aliases only, ignoring case, spaces and full stops', () => {
    const m = buildMatcher(people)
    expect(['Ada', 'ADA', 'bro.  ben cruz', 'Ptr. Cy', 'ptr cy', 'Dan'].map(m)).toEqual(['p1', 'p1', 'p2', 'p3', 'p3', 'p4'])
    expect(['Ben', 'Cy', 'Mystery Guest'].map(m)).toEqual([null, null, null])
  })
  it('suggests, but only when one person fits', () => {
    expect(suggestMatch('Ben', people)).toEqual({ id: 'p2', reason: 'Same first name' })
    expect(suggestMatch('Ben Cruz', people)).toEqual({ id: 'p2', reason: 'Same name without title' })
    expect(suggestMatch('Mystery Guest', people)).toBeNull()
    expect(suggestMatch('Bro. Al', [...people, { ...people[0], id: 'x', name: 'Bro. Al One' }, { ...people[0], id: 'y', name: 'Bro. Al Two' }])).toBeNull()
  })
})

describe('computeStats', () => {
  const parsed = parseRevised(sheet(cols))
  const all = computeStats(parsed, people, { from: null, to: null, role: 'all', scope: 'all' }, TODAY)
  it('counts each service-role-person once and leaves cancelled services out', () => {
    expect(all.summary.services).toBe(10)
    expect(all.summary.reader).toBe(9) // 11 services, one cancelled, one blank
    expect(all.summary.leader).toBe(10)
    expect(all.summary.unfilledReader).toBe(1)
    expect(all.byRole.service_leader.find((r) => r.key === 'p3')!.count).toBe(6) // the cancelled 22 November is not counted
  })
  it('counts both roles on one Sunday as two assignments and one Sunday', () => {
    const ben = all.people.find((p) => p.key === 'p2')!
    expect([ben.reader, ben.leader, ben.total, ben.uniqueSundays]).toEqual([1, 1, 2, 2])
  })
  it('lists unmatched names with where they appear and a suggestion', () => {
    expect(all.unmatched.map((u) => [u.raw, u.dates.length, u.suggestion?.id ?? null])).toEqual([['Ada / Ben', 1, null], ['Ben', 1, 'p2'], ['Mystery Guest', 1, null]])
  })
  it('separates historical and upcoming, and includes eligible people with no assignment', () => {
    const past = computeStats(parsed, people, { from: null, to: null, role: 'scripture_reader', scope: 'historical' }, TODAY)
    expect(past.byRole.scripture_reader.find((r) => r.key === 'p5')).toMatchObject({ count: 0, eligible: true, joined: '2026-12-01' })
    expect(past.summary.upcoming).toBe(0)
    expect(all.summary.upcoming).toBe(12) // 27 December and five January services, both roles
  })
  it('shares each filled service among the people eligible that day', () => {
    const past = computeStats(parsed, people, { from: null, to: null, role: 'all', scope: 'historical' }, TODAY)
    // Three filled historical reader slots, all before Eli's start date: shared between Ada and Ben.
    expect(past.byRole.scripture_reader.find((r) => r.key === 'p1')!.share).toBeCloseTo(1.5)
    expect(past.byRole.scripture_reader.find((r) => r.key === 'p5')!.share).toBe(0)
    expect(past.eligibilityKnown).toBe(false)
  })
  it('warns about upcoming inactive people, unlinked names and back-to-back services', () => {
    const jan3 = all.upcoming.find((u) => u.date === '2027-01-03')!
    expect(jan3.cells.service_leader.warnings).toEqual(['Inactive volunteer'])
    expect(all.upcoming.find((u) => u.date === '2027-01-10')!.cells.scripture_reader.warnings).toEqual(['Not linked to a volunteer'])
    expect(all.upcoming.find((u) => u.date === '2027-01-24')!.cells.service_leader.warnings).toEqual(['Also serves the service before'])
  })
  it('keeps months without assignments in the trend', () => {
    const r = computeStats(parsed, people, { from: '2026-10-01', to: '2027-01-31', role: 'all', scope: 'all' }, TODAY)
    expect(r.monthly.map((m) => [m.month, m.leader])).toEqual([['2026-10', 0], ['2026-11', 4], ['2026-12', 1], ['2027-01', 5]])
  })
})

describe('profiles and exports', () => {
  it('builds a person profile with both roles', () => {
    const p = computeProfile(parseRevised(sheet(cols)), people, 'p2', null, null, TODAY)!
    expect([p.byRole.scripture_reader, p.byRole.service_leader, p.total, p.uniqueSundays, p.last]).toEqual([1, 1, 2, 2, '2026-11-15'])
  })
  it('writes CSV that a spreadsheet cannot run as a formula', () => {
    expect(toCsv([['Name', 'Note'], ['=HYPERLINK("x")', '+1'], ['a,b', '@x']])).toBe('Name,Note\r\n"\'=HYPERLINK(""x"")",\'+1\r\n"a,b",\'@x\r\n')
  })
})
