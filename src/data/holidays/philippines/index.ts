import { HOLIDAYS_2026 } from './2026'
import { HOLIDAYS_2027 } from './2027'
import type { HolidayYear, PhilippineHoliday } from './types'

/**
 * Philippine holidays, verified year by year against the presidential proclamations. To add a
 * year or an amendment: add or edit that year's file from the proclamation text (date as
 * YYYY-MM-DD, classification exactly as proclaimed, the proclamation number, its source URL and
 * the date you checked it), register it below, and run the holiday tests. Years not listed here
 * are "not yet verified": the calendar says so instead of showing an empty month.
 */
const YEARS: HolidayYear[] = [HOLIDAYS_2026, HOLIDAYS_2027]
const BY_YEAR = new Map(YEARS.map((y) => [y.year, y]))
const BY_DATE = new Map<string, PhilippineHoliday[]>()
for (const y of YEARS) for (const h of y.holidays) BY_DATE.set(h.date, [...(BY_DATE.get(h.date) ?? []), h])

export type { PhilippineHoliday, HolidayYear }
export const HOLIDAY_TYPE_LABEL: Record<PhilippineHoliday['type'], string> = {
  regular: 'Regular Holiday',
  'special-non-working': 'Special Non-Working Day',
  'special-working': 'Special Working Day',
}

export const isVerifiedYear = (year: number) => BY_YEAR.has(year)
export const pendingFor = (year: number) => BY_YEAR.get(year)?.pending ?? []
export const holidaysOn = (date: string): PhilippineHoliday[] => BY_DATE.get(date) ?? []
/** The next national holidays on or after a date (YYYY-MM-DD), across the verified years. */
export function upcomingHolidays(from: string, count = 3): PhilippineHoliday[] {
  return YEARS.flatMap((y) => y.holidays).filter((h) => h.scope === 'national' && h.date >= from).sort((a, b) => a.date.localeCompare(b.date)).slice(0, count)
}
export const ALL_HOLIDAYS = YEARS.flatMap((y) => y.holidays)
