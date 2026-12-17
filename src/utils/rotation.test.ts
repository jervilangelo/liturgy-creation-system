import { describe, expect, it } from 'vitest'
import { LISTS } from '../config/assignments'
import { addDays, detectTemplate } from './dateUtils'
import {
  ROTATION_START,
  hasConflict,
  isUnavailable,
  overlaps,
  rankCandidates,
  recommend,
  recommendAll,
  rotationStats,
  type Declaration,
  type Role,
  type ServiceRecord,
} from './rotation'

const SL = LISTS.serviceLeader
const SR = LISTS.scriptureReader
let n = 0
const decl = (member: string, start: string, end = start): Declaration => ({ id: 'd' + ++n, member, start, end, reason: null, declaredBy: null, updatedAt: start })
const service = (date: string, serviceLeader?: string, scriptureReader?: string): ServiceRecord => ({
  date,
  templateId: detectTemplate(date),
  assignments: { ...(serviceLeader && { serviceLeader }), ...(scriptureReader && { scriptureReader }) },
})
const sundays = (from: string, count: number) => Array.from({ length: count }, (_, i) => addDays(from, 7 * i))
const rec = (role: Role, date: string, history: ServiceRecord[] = [], ds: Declaration[] = [], other?: string) =>
  recommend(role, date, detectTemplate(date), history, ds, other)

/** Plans `weeks` Sundays in order, accepting every suggestion, as a planner would. */
function simulate(weeks: number, ds: Declaration[] = [], start = ROTATION_START) {
  const history: ServiceRecord[] = []
  for (const date of sundays(start, weeks)) {
    const all = recommendAll(date, detectTemplate(date), history, ds, {})
    history.push(service(date, all.serviceLeader.member ?? undefined, all.scriptureReader.member ?? undefined))
  }
  return history
}
const counts = (history: ServiceRecord[], role: Role) =>
  LISTS[role].map((m) => history.filter((s) => s.assignments[role] === m).length)

describe('effective date', () => {
  it('suggests nothing before December 27, 2026', () => {
    expect(rec('serviceLeader', '2026-12-26').status).toBe('inactive')
    expect(rec('serviceLeader', '2026-12-20').status).toBe('inactive')
    expect(hasConflict(SL[0], '2026-12-20', [decl(SL[0], '2026-12-20')])).toBe(false)
  })
  it('suggests from December 27, 2026, across the new year', () => {
    expect(rec('serviceLeader', '2026-12-27')).toMatchObject({ status: 'ok', limitedHistory: true })
    const history = simulate(3)
    expect(history.map((s) => s.date)).toEqual(['2026-12-27', '2027-01-03', '2027-01-10'])
    expect(new Set(history.map((s) => s.assignments.serviceLeader)).size).toBe(3)
  })
})

describe('fairness', () => {
  it('prefers the member with the fewest recent assignments', () => {
    const history = [service('2026-12-06', SL[0]), service('2026-12-13', SL[1]), service('2026-12-20', SL[0]), service('2026-11-29', SL[2])]
    const r = rec('serviceLeader', '2027-01-03', history)
    expect([SL[3], SL[4]]).toContain(r.member)
    expect(r.reasons).toContain('No assignment in available records')
  })
  it('breaks equal counts by the longest time since serving', () => {
    const history = SL.map((m, i) => service(addDays('2026-11-01', 7 * i), m))
    // Everyone served once; SL[0] served longest ago.
    expect(rec('serviceLeader', '2027-01-03', history).member).toBe(SL[0])
  })
  it('avoids consecutive Sundays when anyone else can serve, and relaxes only when no one can', () => {
    const history = [service('2026-12-27', SL[0])]
    expect(rec('serviceLeader', '2027-01-03', history).member).not.toBe(SL[0])
    const others = SL.slice(1).map((m) => decl(m, '2027-01-03'))
    const only = rec('serviceLeader', '2027-01-03', history, others)
    expect(only.member).toBe(SL[0])
    expect(only.reasons).toContain('Serves an adjacent Sunday; no one else is available')
  })
  it('counts future finalized services, once, and never the date being planned', () => {
    const history = [service('2027-01-10', SL[1]), service('2027-01-03', SL[0])]
    const ranked = rankCandidates('serviceLeader', '2027-01-03', history, [])
    expect(ranked.find((c) => c.member === SL[0])!.recent).toBe(0)
    // Serving the following Sunday counts as consecutive.
    expect(ranked.find((c) => c.member === SL[1])!.consecutive).toBe(true)
  })
  it('uses the latest version of a revised service', () => {
    const history = [service('2026-12-27', SL[0]), service('2026-12-27', SL[2])]
    const ranked = rankCandidates('serviceLeader', '2027-01-10', history, [])
    expect(ranked.find((c) => c.member === SL[0])!.recent).toBe(0)
    expect(ranked.find((c) => c.member === SL[2])!.recent).toBe(1)
  })
  it('rotates the final tie-break so no name is favoured by list position', () => {
    const first = new Set(sundays(ROTATION_START, SL.length).map((d) => rec('serviceLeader', d).member))
    expect(first.size).toBe(SL.length)
  })
})

describe('availability', () => {
  it('never suggests a member on a declared date, single, multiple, ranged or overlapping', () => {
    const ds = [decl(SL[0], '2027-01-03'), decl(SL[0], '2027-01-17'), decl(SL[1], '2027-01-01', '2027-01-31'), decl(SL[1], '2027-01-20', '2027-02-14')]
    for (const date of sundays('2026-12-27', 10)) {
      const r = rec('serviceLeader', date, [], ds)
      expect(isUnavailable(r.member!, date, ds)).toBe(false)
    }
    expect(isUnavailable(SL[1], '2027-02-14', ds)).toBe(true)
    expect(isUnavailable(SL[1], '2027-02-21', ds)).toBe(false)
  })
  it('reports when no member is available, and suggests no one', () => {
    const r = rec('scriptureReader', '2027-01-03', [], SR.map((m) => decl(m, '2027-01-03')))
    expect(r).toMatchObject({ status: 'none', member: null })
  })
  it('keeps one person out of both roles on the same day', () => {
    const both = recommendAll('2027-01-03', 'communion', [], [], { serviceLeader: SR[0] })
    expect(both.scriptureReader.member).not.toBe(SR[0])
    expect(rec('scriptureReader', '2027-01-03', [], [], SR[2]).member).not.toBe(SR[2])
  })
  it('flags a chosen member who becomes unavailable and offers a replacement', () => {
    const ds = [decl(SR[1], '2027-01-10')]
    expect(hasConflict(SR[1], '2027-01-10', ds)).toBe(true)
    const replacement = recommend('scriptureReader', '2027-01-10', 'cpp', [], ds, undefined, SR[1])
    expect(replacement.member).not.toBe(SR[1])
  })
  it('picks up declarations made since the last calculation', () => {
    const before = rec('serviceLeader', '2027-01-03').member!
    expect(rec('serviceLeader', '2027-01-03', [], [decl(before, '2027-01-03')]).member).not.toBe(before)
  })
  it('finds overlapping or adjacent declarations to merge', () => {
    const ds = [decl(SL[0], '2027-01-01', '2027-01-10'), decl(SL[0], '2027-02-01')]
    expect(overlaps(ds, SL[0], '2027-01-11', '2027-01-20').map((d) => d.start)).toEqual(['2027-01-01'])
    expect(overlaps(ds, SL[1], '2027-01-05', '2027-01-06')).toEqual([])
  })
})

describe('52-Sunday simulation', () => {
  it('spreads both roles evenly when everyone is always available', () => {
    const history = simulate(52)
    for (const role of ['serviceLeader', 'scriptureReader'] as const) {
      const c = counts(history, role)
      expect(Math.max(...c) - Math.min(...c)).toBeLessThanOrEqual(1)
      expect(c.reduce((a, b) => a + b)).toBe(52)
      // Nobody serves two Sundays running.
      for (let i = 1; i < history.length; i++) expect(history[i].assignments[role]).not.toBe(history[i - 1].assignments[role])
    }
  })
  it('respects time away and does not hand a returning member a run of Sundays', () => {
    const away = [decl(SR[0], '2027-02-01', '2027-03-31')]
    const history = simulate(52, away)
    for (const s of history) expect(s.assignments.scriptureReader === SR[0] && isUnavailable(SR[0], s.date, away)).toBe(false)
    const after = history.filter((s) => s.date > '2027-03-31').slice(0, 8)
    const theirs = after.filter((s) => s.assignments.scriptureReader === SR[0]).length
    expect(theirs).toBeLessThanOrEqual(2)
    for (let i = 1; i < history.length; i++) expect(history[i].assignments.scriptureReader).not.toBe(history[i - 1].assignments.scriptureReader)
    // Over the whole year, the absent member serves less, in proportion to time away.
    const c = counts(history, 'scriptureReader')
    expect(c[0]).toBeLessThan(Math.min(...c.slice(1)))
  })
})

describe('rotation panel', () => {
  it('reports counts against fair share, last and upcoming dates', () => {
    const history = [service('2026-12-27', SL[0], SR[0]), service('2027-01-03', SL[1], SR[1]), service('2027-01-24', SL[0], SR[2])]
    const rows = rotationStats('serviceLeader', history, [decl(SL[2], '2027-01-01', '2027-01-31')], '2026-12-01', '2027-01-10', '2027-01-10')
    const first = rows.find((r) => r.member === SL[0])!
    expect(first).toMatchObject({ count: 1, lastServed: '2026-12-27', upcoming: '2027-01-24' })
    expect(rows.find((r) => r.member === SL[2])).toMatchObject({ available: false, count: 0 })
    // SL[2] was away on Jan 3, so its fair share is smaller than the others'.
    expect(rows.find((r) => r.member === SL[2])!.share).toBeLessThan(first.share)
  })
})
