/**
 * Philippine Time (Asia/Manila, UTC+8, no daylight saving) for the header clock and calendar.
 * Everything is computed from the instant with an explicit time zone, never the browser's own,
 * and calendar arithmetic works on plain YYYY-MM-DD dates (UTC midnights), so no date shifts.
 */
export const MANILA = 'Asia/Manila'

const partsFmt = new Intl.DateTimeFormat('en-US', { timeZone: MANILA, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
export function manilaParts(at: Date = new Date()) {
  const p = Object.fromEntries(partsFmt.formatToParts(at).map((x) => [x.type, x.value]))
  return { year: Number(p.year), month: Number(p.month), day: Number(p.day), hour: Number(p.hour), minute: Number(p.minute) }
}
export function manilaDate(at: Date = new Date()): string {
  const p = manilaParts(at)
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`
}
/** "8:42 PM" */
export function clockText(at: Date = new Date()): string {
  const { hour, minute } = manilaParts(at)
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`
}
/** Milliseconds until the Manila minute changes (Manila minutes align with UTC minutes). */
export const msToNextMinute = (at: Date = new Date()) => 60_000 - (at.getTime() % 60_000)

const utc = (iso: string) => new Date(iso + 'T00:00:00Z')
const iso = (d: Date) => d.toISOString().slice(0, 10)
export const addDays = (date: string, n: number) => iso(new Date(utc(date).getTime() + n * 86_400_000))
/** Shift a { year, month } by whole months. */
export function addMonths(ym: { year: number; month: number }, n: number) {
  const index = ym.year * 12 + (ym.month - 1) + n
  return { year: Math.floor(index / 12), month: (index % 12) + 1 }
}
export const weekdayOf = (date: string) => utc(date).getUTCDay()

/** Six weeks (Sunday first) covering a month; days outside it are marked. */
export function monthGrid(year: number, month: number): { date: string; day: number; inMonth: boolean; weekday: number }[] {
  const first = `${year}-${String(month).padStart(2, '0')}-01`
  const start = addDays(first, -weekdayOf(first))
  return Array.from({ length: 42 }, (_, i) => {
    const date = addDays(start, i)
    return { date, day: Number(date.slice(8)), inMonth: Number(date.slice(5, 7)) === month, weekday: i % 7 }
  })
}

const longFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
const monthFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'long', year: 'numeric' })
const shortFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' })
/** "Tuesday, December 22, 2026" for a YYYY-MM-DD date. */
export const longDate = (date: string) => longFmt.format(utc(date))
export const monthTitle = (year: number, month: number) => monthFmt.format(utc(`${year}-${String(month).padStart(2, '0')}-01`))
export const shortDate = (date: string) => shortFmt.format(utc(date))
