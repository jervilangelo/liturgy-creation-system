import { describe, expect, it } from 'vitest'
import { ALL_HOLIDAYS, holidaysOn, isVerifiedYear, pendingFor, upcomingHolidays } from '../data/holidays/philippines'
import { addMonths, clockText, longDate, manilaDate, monthGrid, msToNextMinute, weekdayOf } from './manilaTime'

describe('Philippine Time', () => {
  it('uses Asia/Manila (UTC+8) whatever the instant', () => {
    expect(clockText(new Date('2026-12-22T12:42:30Z'))).toBe('8:42 PM')
    expect(clockText(new Date('2026-12-22T16:00:00Z'))).toBe('12:00 AM')
    expect(clockText(new Date('2026-12-22T04:05:00Z'))).toBe('12:05 PM')
    expect(clockText(new Date('2026-12-22T00:59:00Z'))).toBe('8:59 AM')
  })

  it('changes the date at Manila midnight, not UTC midnight', () => {
    expect(manilaDate(new Date('2026-12-31T15:59:59Z'))).toBe('2026-12-31')
    expect(manilaDate(new Date('2026-12-31T16:00:00Z'))).toBe('2027-01-01')
  })

  it('waits exactly until the next minute', () => {
    expect(msToNextMinute(new Date('2026-12-22T12:42:30.250Z'))).toBe(29_750)
  })
})

describe('mini calendar grid', () => {
  it('starts on Sunday and marks days outside the month', () => {
    const g = monthGrid(2026, 12)
    expect(g).toHaveLength(42)
    expect(g[0]).toMatchObject({ date: '2026-11-29', inMonth: false, weekday: 0 })
    expect(g.find((c) => c.date === '2026-12-01')).toMatchObject({ inMonth: true, weekday: 2 })
    expect(g.filter((c) => c.inMonth)).toHaveLength(31)
  })

  it('handles leap years and year boundaries', () => {
    expect(monthGrid(2028, 2).filter((c) => c.inMonth)).toHaveLength(29)
    expect(monthGrid(2027, 2).filter((c) => c.inMonth)).toHaveLength(28)
    expect(addMonths({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 })
    expect(addMonths({ year: 2027, month: 1 }, -1)).toEqual({ year: 2026, month: 12 })
    expect(addMonths({ year: 2026, month: 3 }, -15)).toEqual({ year: 2024, month: 12 })
  })

  it('formats dates without shifting them', () => {
    expect(longDate('2026-12-25')).toBe('Friday, December 25, 2026')
    expect(weekdayOf('2027-01-01')).toBe(5)
  })
})

describe('Philippine holidays', () => {
  it('match the proclamations', () => {
    expect(holidaysOn('2026-12-25').map((h) => [h.name, h.type])).toEqual([['Christmas Day', 'regular']])
    expect(holidaysOn('2026-12-24')[0].type).toBe('special-non-working')
    expect(holidaysOn('2026-02-25')[0].type).toBe('special-working')
    expect(holidaysOn('2026-03-20')[0].proclamationReference).toBe('Proclamation No. 1189, s. 2026')
    expect(holidaysOn('2027-03-25')[0].name).toBe('Maundy Thursday')
    expect(holidaysOn('2026-11-17')[0]).toMatchObject({ scope: 'local', area: 'National Capital Region' })
  })

  it('never marks an ordinary Sunday', () => {
    expect(holidaysOn('2026-12-27')).toEqual([])
  })

  it('has one record per holiday, on the weekday the proclamation states', () => {
    const ids = ALL_HOLIDAYS.map((h) => h.id)
    expect(new Set(ids).size).toBe(ids.length)
    // Spot checks against the weekdays printed in the proclamations.
    expect(weekdayOf('2026-08-31')).toBe(1) // National Heroes Day, last Monday of August
    expect(weekdayOf('2027-08-30')).toBe(1)
    expect(weekdayOf('2026-04-02')).toBe(4) // Maundy Thursday
    expect(weekdayOf('2027-03-25')).toBe(4)
  })

  it('lists upcoming national holidays and says which years are verified', () => {
    expect(upcomingHolidays('2026-12-22').map((h) => h.date)).toEqual(['2026-12-24', '2026-12-25', '2026-12-30'])
    expect(upcomingHolidays('2026-11-15').map((h) => h.date)).not.toContain('2026-11-16')
    expect(isVerifiedYear(2027)).toBe(true)
    expect(isVerifiedYear(2028)).toBe(false)
    expect(pendingFor(2027)).toEqual(['Eid’l Fitr', 'Eid’l Adha'])
  })
})
