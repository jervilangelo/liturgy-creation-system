import { describe, expect, it } from 'vitest'
import { creedAdvice, isPreviousMonth, listCreed } from './creedRotation'

describe('creed rotation', () => {
  it('suggests the other creed after last month’s finalized one', () => {
    expect(creedAdvice('2026-12-27', { date: '2026-11-29', creed: 'Nicene Creed' })).toEqual({
      suggestion: 'Apostles Creed', reference: 'Last month we did Nicene Creed — November 29, 2026.', lastMonth: true,
    })
    expect(creedAdvice('2027-01-31', { date: '2026-12-27', creed: 'Apostles Creed' }).suggestion).toBe('Nicene Creed')
    expect(creedAdvice('2027-02-28', { date: '2027-01-31', creed: 'Nicene Creed' }).suggestion).toBe('Apostles Creed')
  })

  it('follows a manual choice: a Nicene December means Apostles’ in January', () => {
    expect(creedAdvice('2027-01-31', { date: '2026-12-27', creed: 'Nicene Creed' }).suggestion).toBe('Apostles Creed')
  })

  it('names an older service accurately instead of calling it last month', () => {
    expect(creedAdvice('2027-01-31', { date: '2026-10-25', creed: 'Nicene Creed' })).toEqual({
      suggestion: 'Apostles Creed', reference: 'Previously used: Nicene Creed — October 25, 2026.', lastMonth: false,
    })
  })

  it('invents nothing without a record, or with an unreadable one', () => {
    const none = { suggestion: null, reference: 'No previous creed reading recorded.', lastMonth: false }
    expect(creedAdvice('2026-12-27', null)).toEqual(none)
    expect(creedAdvice('2026-12-27', { date: '2026-11-29', creed: 'Heidelberg' })).toEqual(none)
    expect(creedAdvice('2026-12-27', { date: '2026-12-27', creed: 'Nicene Creed' })).toEqual(none)
  })

  it('reads stored spellings and month boundaries', () => {
    expect(listCreed("Apostles' Creed")).toBe('Apostles Creed')
    expect(listCreed('nicene creed')).toBe('Nicene Creed')
    expect(isPreviousMonth('2026-12-27', '2027-01-31')).toBe(true)
    expect(isPreviousMonth('2026-11-29', '2027-01-31')).toBe(false)
    expect(isPreviousMonth('2027-01-31', '2027-02-28')).toBe(true)
  })
})
