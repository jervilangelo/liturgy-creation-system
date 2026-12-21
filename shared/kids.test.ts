import { describe, expect, it } from 'vitest'
import { FakeSheet, fixtureGrid } from './kids.fixture'
import {
  ConflictError,
  foodFor,
  parseCurriculum,
  parseDateText,
  parsePesos,
  pesos,
  plan,
  PlanError,
  reflow,
  sundayOccurrence,
  verify,
  type Context,
  type MenuItem,
  type Op,
  type Schedule,
} from './kids'

const ctx = (today = '2026-12-21', completed: number[] = []): Context => ({ today, completed: new Set(completed) })
const dates = (s: Schedule) => Object.fromEntries(s.rows.filter((r) => r.lesson !== null).map((r) => [r.lesson, r.date]))
const people = (s: Schedule, n: number) => {
  const r = s.rows.find((x) => x.lesson === n)!
  return [r.teacher, r.assistants]
}

/** Plans, applies to the fake sheet, re-reads and checks the result was verified. */
function run(sheet: FakeSheet, op: Op, c = ctx()) {
  const before = parseCurriculum(sheet.grid)
  const p = plan(before, op, c, 1)
  sheet.apply(p.requests)
  const after = parseCurriculum(sheet.grid)
  expect(verify(after, p.expected)).toEqual([])
  for (const a of p.snapshot.after) a.sig = after.rows.find((r) => r.id === a.id)!.sig
  return { p, after }
}
/** The fixture with its duplicate date (Lesson 29 and the break on Feb 14) resolved. */
function resolved() {
  const sheet = new FakeSheet(fixtureGrid())
  run(sheet, { kind: 'edit', id: 'L:29', expect: { date: '2027-02-14' }, set: { date: '2027-02-21' }, assign: 'lesson' })
  return sheet
}

describe('reading the curriculum', () => {
  const s = parseCurriculum(new FakeSheet(fixtureGrid()).grid)
  it('finds volumes, lessons, statuses and chained dates', () => {
    expect(s.sections.map((x) => x.title)).toEqual(['Volume 2: Christ, Redemption, Grace', 'Part 3: Spirit, Restoration, Growing in Grace'])
    expect(s.sections[0].note).toBe('Sunday School Break: August')
    expect(dates(s)).toMatchObject({ 21: '2026-09-06', 22: '2026-09-13', 23: '2026-09-27', 24: '2027-01-10', 28: '2027-02-07', 30: '2027-02-21', 31: null })
    const byLabel = (l: string) => s.rows.find((r) => r.label === l)!
    expect(byLabel('NO CLASS (Conference)').status).toBe('cancelled')
    expect(byLabel('Break/Team Meeting').status).toBe('break')
    expect(byLabel('CAROL SUNDAY (Kids\u2019 performance)').status).toBe('special')
    expect(s.rows.find((r) => r.lesson === 31)!.status).toBe('unscheduled')
  })
  it('keeps a text holiday range as text and reports duplicate dates', () => {
    expect(s.spans).toEqual([expect.objectContaining({ text: 'December-January 3, 2027', after: '2026-12-06', before: '2027-01-10' })])
    expect(s.conflicts).toEqual([{ date: '2027-02-14', ids: ['S:break/team meeting@2027-02-14', 'L:29'] }])
  })
  it('reads smart-chip links with their labels and shared resources per volume', () => {
    expect(s.rows.find((r) => r.lesson === 22)!.plan).toEqual([{ label: 'Lesson 22', url: 'https://docs.google.com/document/d/plan-22/edit', kind: 'doc' }])
    expect(s.sections[0].shared).toEqual([])
  })
  it('reads text dates, inferring a missing year from the row before', () => {
    expect(parseDateText('January 10, 2027', null)).toBe('2027-01-10')
    expect(parseDateText('December 6', '2026-11-29')).toBe('2026-12-06')
    expect(parseDateText('January 3', '2026-12-06')).toBe('2027-01-03')
    expect(parseDateText('December-January 3, 2027', '2026-12-06')).toBeNull()
  })
})

describe('reflow', () => {
  const none = () => null
  it('moves each lesson to the next Sunday a lesson already held, adding one at the end', () => {
    const lessons = ['01-10', '01-17', '01-24', '01-31', '02-07'].map((d, i) => ({ id: 'L' + (28 + i), date: '2027-' + d }))
    const r = reflow(lessons, '2027-01-10', none, none)
    expect([...r.moves]).toEqual([['L28', '2027-01-17'], ['L29', '2027-01-24'], ['L30', '2027-01-31'], ['L31', '2027-02-07'], ['L32', '2027-02-14']])
    expect(r.created).toEqual(['2027-02-14'])
  })
  it('skips a blocked Sunday and keeps the gaps the schedule already had', () => {
    const blocked = (d: string) => (d === '2027-02-21' ? 'Conference' : null)
    const lessons = [{ id: 'a', date: '2027-01-10' }, { id: 'b', date: '2027-01-24' }, { id: 'c', date: '2027-02-14' }]
    const r = reflow(lessons, '2027-01-10', blocked, none)
    expect([...r.moves]).toEqual([['a', '2027-01-24'], ['b', '2027-02-14'], ['c', '2027-02-28']])
  })
  it('stops as soon as a lesson can keep its date', () => {
    const r = reflow([{ id: 'a', date: '2027-01-17' }, { id: 'b', date: '2027-02-21' }], '2027-01-17', () => null, () => null)
    expect([...r.moves]).toEqual([['a', '2027-02-21'], ['b', '2027-02-28']])
    const s = reflow([{ id: 'a', date: '2027-01-24' }, { id: 'b', date: '2027-01-31' }], '2027-01-17', () => null, () => null)
    expect(s.moves.size).toBe(0)
  })
})

describe('cancelling a class', () => {
  it('asks for review when the chain reaches a date two rows claim', () => {
    const s = parseCurriculum(new FakeSheet(fixtureGrid()).grid)
    const p = plan(s, { kind: 'cancel', id: 'L:25', reason: 'Conference', reschedule: true, assign: 'date' }, ctx(), 1)
    expect(p.review.join(' ')).toMatch(/February 14, 2027 already has “Break\/Team Meeting”/)
  })

  it('moves the lesson and every later lesson, keeps people with their Sundays, and skips the break', () => {
    const sheet = resolved()
    const { p, after } = run(sheet, { kind: 'cancel', id: 'L:25', reason: 'Conference', reschedule: true, assign: 'date' })
    expect(dates(after)).toMatchObject({ 24: '2027-01-10', 25: '2027-01-24', 26: '2027-01-31', 27: '2027-02-07', 28: '2027-02-21', 29: '2027-02-28', 30: '2027-03-07', 31: null })
    expect(people(after, 25)).toEqual(['Kai', 'Lea'])
    expect(people(after, 27)).toEqual(['Oli', 'Pia'])
    expect(people(after, 28)).toEqual(['Quin', 'Rae'])
    expect(people(after, 30)).toEqual(['', ''])
    const cancelled = after.rows.find((r) => r.label === 'NO CLASS (Conference)' && r.date === '2027-01-17')!
    expect(cancelled.status).toBe('cancelled')
    // The break keeps its Sunday and now sits before Lesson 28, still inside Volume 2.
    const order = after.rows.filter((r) => r.section === 0 && (r.kind === 'lesson' || r.kind === 'special')).map((r) => r.lesson ?? r.label)
    expect(order.slice(-4)).toEqual([26, 27, 'Break/Team Meeting', 28])
    expect(after.rows.find((r) => r.label === 'Break/Team Meeting')!.date).toBe('2027-02-14')
    // Links stay with their lessons; formulas still chain the dates.
    expect(after.rows.find((r) => r.lesson === 25)!.plan[0].url).toBe('https://docs.google.com/document/d/plan-25/edit')
    const a = (lesson: number) => sheet.grid[after.rows.find((r) => r.lesson === lesson)!.row - 1].values![0].userEnteredValue
    expect(a(25)).toEqual({ formulaValue: expect.stringMatching(/^=A\d+\+7$/) })
    expect(a(24)).toEqual({ numberValue: expect.any(Number) })
    expect(p.changes.filter((c) => c.kind === 'moved')).toHaveLength(6)
    expect(p.created).toEqual(['2027-03-07'])
    expect(sheet.merges).toHaveLength(1)
    expect(sheet.column()).toContain('December-January 3, 2027')
  })

  it('can move people with their lessons instead', () => {
    const { after } = run(resolved(), { kind: 'cancel', id: 'L:25', reason: '', reschedule: true, assign: 'lesson' })
    expect(people(after, 25)).toEqual(['Ivy', 'Jo'])
    expect(after.rows.some((r) => r.label === 'NO CLASS')).toBe(true)
  })

  it('without rescheduling, leaves the lesson unscheduled and later dates where they were', () => {
    const { after } = run(resolved(), { kind: 'cancel', id: 'L:25', reason: 'No kids present', reschedule: false, assign: 'date' })
    expect(dates(after)).toMatchObject({ 25: null, 26: '2027-01-24', 27: '2027-01-31', 28: '2027-02-07' })
    expect(after.rows.find((r) => r.lesson === 25)!.status).toBe('unscheduled')
  })

  it('crosses the year end and keeps the Christmas break rows ahead of the moved lesson', () => {
    const sheet = resolved()
    const { after } = run(sheet, { kind: 'cancel', id: 'L:23', reason: 'Typhoon', reschedule: true, assign: 'date' }, ctx('2026-09-20'))
    expect(dates(after)).toMatchObject({ 23: '2027-01-10', 24: '2027-01-17', 28: '2027-02-21', 29: '2027-02-28', 30: '2027-03-07' })
    const vol = after.rows.filter((r) => r.section === 0 && r.kind !== 'header' && r.kind !== 'section' && r.kind !== 'title').map((r) => r.lesson ?? r.date ?? r.dateText)
    expect(vol.slice(0, 7)).toEqual([21, 22, '2026-09-20', '2026-09-27', '2026-12-06', 'December-January 3, 2027', 23])
  })

  it('handles consecutive cancellations without losing or repeating a lesson', () => {
    const sheet = resolved()
    run(sheet, { kind: 'cancel', id: 'L:25', reason: 'A', reschedule: true, assign: 'date' })
    const { after } = run(sheet, { kind: 'cancel', id: 'L:25', reason: 'B', reschedule: true, assign: 'date' })
    expect(dates(after)).toMatchObject({ 24: '2027-01-10', 25: '2027-01-31', 26: '2027-02-07', 27: '2027-02-21', 28: '2027-02-28', 29: '2027-03-07', 30: '2027-03-14' })
    const lessons = after.rows.filter((r) => r.lesson !== null).map((r) => r.lesson)
    expect(lessons).toEqual([21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33])
  })

  it('refuses past classes and never moves a completed one', () => {
    const s = parseCurriculum(resolved().grid)
    expect(() => plan(s, { kind: 'cancel', id: 'L:22', reason: '', reschedule: true, assign: 'date' }, ctx(), 1)).toThrow(PlanError)
    const p = plan(s, { kind: 'cancel', id: 'L:25', reason: '', reschedule: true, assign: 'date' }, ctx('2026-12-21', [27]), 1)
    expect(p.review.join(' ')).toMatch(/Lesson 27 is recorded as completed/)
  })
})

describe('undo', () => {
  it('restores dates, people and order exactly', () => {
    const sheet = resolved()
    const original = parseCurriculum(sheet.grid)
    const { p } = run(sheet, { kind: 'cancel', id: 'L:25', reason: 'Conference', reschedule: true, assign: 'date' })
    const { after } = run(sheet, { kind: 'restore', history: p.snapshot })
    expect(after.rows.map((r) => [r.id, r.date, r.teacher, r.assistants])).toEqual(original.rows.map((r) => [r.id, r.date, r.teacher, r.assistants]))
    expect(sheet.column()).toEqual(new FakeSheet(sheet.grid).column())
  })
  it('refuses when an affected row changed afterwards', () => {
    const sheet = resolved()
    const { p } = run(sheet, { kind: 'cancel', id: 'L:25', reason: 'Conference', reschedule: true, assign: 'date' })
    run(sheet, { kind: 'edit', id: 'L:26', expect: { teacher: 'Mio' }, set: { teacher: 'Someone else' } })
    expect(() => plan(parseCurriculum(sheet.grid), { kind: 'restore', history: p.snapshot }, ctx(), 1)).toThrow(/Lesson 26/)
  })
})

describe('editing', () => {
  it('writes free-text names exactly as typed, never as formulas', () => {
    const sheet = resolved()
    const { p, after } = run(sheet, { kind: 'edit', id: 'L:24', expect: { teacher: 'Gil', assistants: 'Hana' }, set: { teacher: '=jimwell', assistants: 'pam g, Jen' } })
    expect(people(after, 24)).toEqual(['=jimwell', 'pam g, Jen'])
    expect(JSON.stringify(p.requests)).toContain('"stringValue":"=jimwell"')
  })
  it('reports what the sheet says when someone changed it first', () => {
    const s = parseCurriculum(resolved().grid)
    try {
      plan(s, { kind: 'edit', id: 'L:24', expect: { teacher: 'Old name' }, set: { teacher: 'New' } }, ctx(), 1)
      throw new Error('expected a conflict')
    } catch (e) {
      expect(e).toBeInstanceOf(ConflictError)
      expect((e as ConflictError).fields).toEqual([{ field: 'teacher', yours: 'Old name', sheet: 'Gil' }])
    }
  })
  it('replaces a lesson plan link with a labelled hyperlink', () => {
    const { after } = run(resolved(), {
      kind: 'edit',
      id: 'L:31',
      expect: { plan: [] },
      set: { plan: [{ label: 'Lesson 31 (draft)', url: 'https://docs.google.com/document/d/new/edit', kind: 'doc' }] },
    })
    expect(after.rows.find((r) => r.lesson === 31)!.plan).toEqual([{ label: 'Lesson 31 (draft)', url: 'https://docs.google.com/document/d/new/edit', kind: 'doc' }])
  })
  it('schedules an unscheduled lesson after the last one', () => {
    const { after } = run(resolved(), { kind: 'edit', id: 'L:31', expect: { date: null }, set: { date: '2027-03-07' } })
    expect(dates(after)).toMatchObject({ 30: '2027-02-28', 31: '2027-03-07', 32: null })
  })
  it('moving a lesson later pushes the lessons it reaches', () => {
    const { after } = run(resolved(), { kind: 'edit', id: 'L:25', expect: { date: '2027-01-17' }, set: { date: '2027-01-31' }, assign: 'lesson' })
    expect(dates(after)).toMatchObject({ 24: '2027-01-10', 25: '2027-01-31', 26: '2027-02-07', 27: '2027-02-21', 28: '2027-02-28' })
  })
  it('refuses to put a lesson before the one it follows', () => {
    const s = parseCurriculum(resolved().grid)
    expect(() => plan(s, { kind: 'edit', id: 'L:25', expect: {}, set: { date: '2027-01-03' } }, ctx(), 1)).toThrow(/after Lesson 24/)
  })
})

describe('adding entries', () => {
  it('inserts a special activity on a free Sunday in date order', () => {
    const { after } = run(resolved(), { kind: 'add', date: '2027-03-07', label: 'Orientation' })
    const part3 = after.rows.filter((r) => r.section === 1 && (r.kind === 'lesson' || r.kind === 'special')).map((r) => r.lesson ?? r.label)
    expect(part3.slice(0, 3)).toEqual([29, 30, 'Orientation'])
  })
  it('sends a Sunday that has a lesson to Cancel Class', () => {
    const s = parseCurriculum(resolved().grid)
    expect(() => plan(s, { kind: 'add', date: '2027-01-17', label: 'Rehearsal' }, ctx(), 1)).toThrow(/Cancel Class/)
  })
})

describe('food and money', () => {
  const menu: MenuItem[] = [
    { sunday: 1, food: 'Pandesal + mayo', drinks: 'Water', centavos: 20000 },
    { sunday: 2, food: 'Biscuits', drinks: 'Juice', centavos: 20000 },
    { sunday: 3, food: 'Pandesal + scrambled egg', drinks: 'Water', centavos: 30000 },
    { sunday: 4, food: 'Biscuits', drinks: 'Juice', centavos: 20000 },
  ]
  it('maps each calendar Sunday to its menu, and asks on a fifth Sunday', () => {
    expect(['2027-01-03', '2027-01-10', '2027-01-17', '2027-01-24', '2027-01-31'].map(sundayOccurrence)).toEqual([1, 2, 3, 4, 5])
    expect(foodFor('2027-01-17', menu)).toEqual({ food: 'Pandesal + scrambled egg', drinks: 'Water', centavos: 30000, source: 'suggested' })
    expect(foodFor('2027-01-31', menu).source).toBe('needed')
    expect(foodFor('2027-01-31', menu, { kind: 'menu', sunday: 2 }).food).toBe('Biscuits')
    expect(foodFor('2027-01-10', menu, { kind: 'custom', food: 'Bread', drinks: 'Milk', centavos: 15050 })).toMatchObject({ centavos: 15050, source: 'override' })
    expect(foodFor('2027-01-10', menu, { kind: 'none' }).centavos).toBe(0)
  })
  it('parses and formats pesos in whole centavos', () => {
    expect(parsePesos('₱1,500.50')).toBe(150050)
    expect(parsePesos('0.1')).toBe(10)
    expect(parsePesos('12.345')).toBeNull()
    expect(parsePesos('-5')).toBeNull()
    expect(pesos(90000)).toBe('₱900.00')
    expect(pesos(-5)).toBe('−₱0.05')
    expect([10, 20].reduce((a, b) => a + b) / 100).toBe(0.3)
  })
})
