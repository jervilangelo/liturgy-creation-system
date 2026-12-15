import type { TemplateId } from '../types/liturgy'

/**
 * All dates are plain calendar dates ("YYYY-MM-DD"). Arithmetic runs in UTC on those
 * calendar values so the result never depends on the device's own timezone.
 */

export const SERVICE_TIMEZONE = 'Asia/Manila'

interface Ymd {
  year: number
  month: number // 1–12
  day: number
}

export function parseIsoDate(iso: string): Ymd | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!match) return null
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])]
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null
  return { year, month, day }
}

export function toIsoDate({ year, month, day }: Ymd): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

/** 0 = Sunday … 6 = Saturday. */
export function weekday(iso: string): number {
  const d = parseIsoDate(iso)
  if (!d) return -1
  return new Date(Date.UTC(d.year, d.month - 1, d.day)).getUTCDay()
}

export function isSunday(iso: string): boolean {
  return weekday(iso) === 0
}

/** Today's calendar date in the service timezone (Asia/Manila). */
export function todayIn(timeZone = SERVICE_TIMEZONE, now = new Date()): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

export function addDays(iso: string, days: number): string {
  const d = parseIsoDate(iso)
  if (!d) return iso
  const date = new Date(Date.UTC(d.year, d.month - 1, d.day + days))
  return toIsoDate({ year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() })
}

/** The coming Sunday in Manila; today if today is a Sunday. */
export function upcomingSunday(now = new Date()): string {
  const today = todayIn(SERVICE_TIMEZONE, now)
  return addDays(today, (7 - weekday(today)) % 7)
}

export function isFirstSundayOfMonth(iso: string): boolean {
  const d = parseIsoDate(iso)
  return !!d && isSunday(iso) && d.day <= 7
}

export function isSecondSundayOfMonth(iso: string): boolean {
  const d = parseIsoDate(iso)
  return !!d && isSunday(iso) && d.day >= 8 && d.day <= 14
}

export function isLastSundayOfMonth(iso: string): boolean {
  const d = parseIsoDate(iso)
  return !!d && isSunday(iso) && d.day + 7 > daysInMonth(d.year, d.month)
}

/** Template for a date. Non-Sundays fall back to the Regular template. */
export function detectTemplate(iso: string): TemplateId {
  if (isFirstSundayOfMonth(iso)) return 'communion'
  if (isSecondSundayOfMonth(iso)) return 'cpp'
  if (isLastSundayOfMonth(iso)) return 'creed'
  return 'regular'
}

/** "December 20, 2026" – the date line of the liturgy. */
export function formatServiceDate(iso: string): string {
  const d = parseIsoDate(iso)
  if (!d) return ''
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(Date.UTC(d.year, d.month - 1, d.day)))
}

export function weekdayName(iso: string): string {
  const d = parseIsoDate(iso)
  if (!d) return ''
  return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'long' }).format(
    new Date(Date.UTC(d.year, d.month - 1, d.day)),
  )
}
