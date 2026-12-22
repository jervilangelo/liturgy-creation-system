import { describe, expect, it } from 'vitest'
import { avatarSlots, detectArrivals, GRACE_MS, logicalPlanners, newTracker, type PresenceEntry } from './arrivals'

const e = (session: string, name: string, me = false): PresenceEntry => ({ session, name, me })
function run(steps: { at: number; entries: PresenceEntry[] }[], myName = 'Jervil') {
  let t = newTracker()
  return steps.map(({ at, entries }) => {
    const r = detectArrivals(t, entries, myName, at)
    t = r.tracker
    return r.arrivals.map((a) => a.name)
  })
}

describe('avatar group', () => {
  it('shows up to three avatars and an accurate overflow count', () => {
    expect([1, 2, 3, 4, 6, 10].map((n) => avatarSlots(n, 4))).toEqual([
      { shown: 1, more: 0 }, { shown: 2, more: 0 }, { shown: 3, more: 0 }, { shown: 3, more: 1 }, { shown: 3, more: 3 }, { shown: 3, more: 7 },
    ])
  })
  it('shows fewer when the space is narrow, never hiding the count', () => {
    expect(avatarSlots(4, 2)).toEqual({ shown: 1, more: 3 })
    expect(avatarSlots(2, 2)).toEqual({ shown: 2, more: 0 })
    expect(avatarSlots(5, 1)).toEqual({ shown: 0, more: 5 })
  })
})

describe('logical planners', () => {
  it('counts several tabs of one planner once, ignoring case and spacing', () => {
    const p = logicalPlanners([e('a', 'Joshua'), e('b', 'joshua '), e('c', 'Jervil', true), e('d', 'Abbey')])
    expect(p.map((x) => [x.name, x.sessions.length, x.me])).toEqual([['Jervil', 1, true], ['Abbey', 1, false], ['Joshua', 2, false]])
  })
})

describe('arrival notifications', () => {
  const me = e('me', 'Jervil', true)

  it('never announces people already online when joining (baseline)', () => {
    expect(run([{ at: 0, entries: [me, e('a', 'Joshua'), e('b', 'Abbey')] }])).toEqual([[]])
  })

  it('announces a genuine new arrival once', () => {
    expect(run([
      { at: 0, entries: [me] },
      { at: 1000, entries: [me, e('a', 'Joshua')] },
      { at: 2000, entries: [me, e('a', 'Joshua')] },
    ])).toEqual([[], ['Joshua'], []])
  })

  it('treats a second tab of the same planner as no arrival', () => {
    expect(run([
      { at: 0, entries: [me, e('a', 'Joshua')] },
      { at: 1000, entries: [me, e('a', 'Joshua'), e('b', 'Joshua')] },
    ])).toEqual([[], []])
  })

  it('does not announce yourself, even from another tab', () => {
    expect(run([
      { at: 0, entries: [me] },
      { at: 1000, entries: [me, e('other-tab', 'Jervil')] },
    ])).toEqual([[], []])
  })

  it('does not announce a quick refresh or reconnect within the grace period', () => {
    expect(run([
      { at: 0, entries: [me, e('a', 'Joshua')] },
      { at: 1000, entries: [me] },
      { at: 5000, entries: [me, e('a2', 'Joshua')] },
    ])).toEqual([[], [], []])
  })

  it('announces someone returning after the grace period', () => {
    expect(run([
      { at: 0, entries: [me, e('a', 'Joshua')] },
      { at: 1000, entries: [me] },
      { at: 1000 + GRACE_MS + 1, entries: [me, e('a2', 'Joshua')] },
    ])).toEqual([[], [], ['Joshua']])
  })

  it('treats a planner switching profiles as no arrival', () => {
    expect(run([
      { at: 0, entries: [me, e('a', 'Joshua')] },
      { at: 1000, entries: [me, e('a', 'Pastor Kim')] },
    ])).toEqual([[], []])
  })

  it('announces several planners arriving together', () => {
    expect(run([
      { at: 0, entries: [me] },
      { at: 1000, entries: [me, e('a', 'Joshua'), e('b', 'Abbey')] },
    ])).toEqual([[], ['Abbey', 'Joshua']])
  })
})
