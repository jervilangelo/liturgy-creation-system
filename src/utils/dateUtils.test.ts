import { describe, expect, it } from 'vitest'
import { detectTemplate, formatServiceDate, isSunday, todayIn, upcomingSunday } from './dateUtils'

/** All Sundays of a month, as YYYY-MM-DD. */
function sundays(year: number, month: number): string[] {
  const out: string[] = []
  for (let day = 1; day <= 31; day++) {
    const d = new Date(Date.UTC(year, month - 1, day))
    if (d.getUTCMonth() !== month - 1) break
    if (d.getUTCDay() === 0) out.push(d.toISOString().slice(0, 10))
  }
  return out
}

describe('detectTemplate', () => {
  it('handles a four-Sunday month (February 2026)', () => {
    const s = sundays(2026, 2)
    expect(s).toEqual(['2026-02-01', '2026-02-08', '2026-02-15', '2026-02-22'])
    expect(s.map(detectTemplate)).toEqual(['communion', 'cpp', 'regular', 'creed'])
  })

  it('handles a five-Sunday month (March 2026)', () => {
    const s = sundays(2026, 3)
    expect(s).toEqual(['2026-03-01', '2026-03-08', '2026-03-15', '2026-03-22', '2026-03-29'])
    expect(s.map(detectTemplate)).toEqual(['communion', 'cpp', 'regular', 'regular', 'creed'])
  })

  it('handles a month whose first Sunday falls on the 7th (June 2026)', () => {
    const s = sundays(2026, 6)
    expect(s[0]).toBe('2026-06-07')
    expect(s.map(detectTemplate)).toEqual(['communion', 'cpp', 'regular', 'creed'])
  })

  it('handles a last Sunday on the 31st and a leap-year February', () => {
    expect(detectTemplate('2026-05-31')).toBe('creed')
    expect(detectTemplate('2026-05-24')).toBe('regular')
    expect(detectTemplate('2032-02-29')).toBe('creed') // Sunday in a leap year
  })

  it('gives every month of 2026–2027 exactly one communion, one CPP and one creed Sunday', () => {
    for (const year of [2026, 2027]) {
      for (let month = 1; month <= 12; month++) {
        const t = sundays(year, month).map(detectTemplate)
        expect(t[0]).toBe('communion')
        expect(t[1]).toBe('cpp')
        expect(t.filter((x) => x === 'cpp')).toHaveLength(1)
        expect(t.at(-1)).toBe('creed')
        expect(t.filter((x) => x === 'communion')).toHaveLength(1)
        expect(t.filter((x) => x === 'creed')).toHaveLength(1)
      }
    }
  })

  it('falls back to Regular for non-Sundays', () => {
    expect(isSunday('2026-12-16')).toBe(false)
    expect(detectTemplate('2026-12-01')).toBe('regular') // a Tuesday in the first week
    expect(detectTemplate('2026-12-08')).toBe('regular') // a Tuesday in the second week
  })
})

describe('Manila dates', () => {
  it('uses the Asia/Manila calendar day, not UTC', () => {
    // 2026-12-19 17:30 UTC is already Sunday 2026-12-20 01:30 in Manila.
    const now = new Date('2026-12-19T17:30:00Z')
    expect(todayIn('Asia/Manila', now)).toBe('2026-12-20')
    expect(upcomingSunday(now)).toBe('2026-12-20')
  })

  it('picks the coming Sunday from a weekday', () => {
    expect(upcomingSunday(new Date('2026-12-15T02:00:00Z'))).toBe('2026-12-20') // Tuesday
    expect(upcomingSunday(new Date('2026-12-26T10:00:00Z'))).toBe('2026-12-27') // Saturday
  })

  it('formats the date line', () => {
    expect(formatServiceDate('2027-01-03')).toBe('January 3, 2027')
  })
})
