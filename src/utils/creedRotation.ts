import { LISTS } from '../config/assignments'
import { formatServiceDate } from './dateUtils'

/**
 * Last Sunday creed rotation: Nicene and Apostles' alternate, based on the creed actually
 * finalized at the most recent earlier Creed Reading service (manual choices included). Nothing is
 * assumed when there is no record.
 */
export interface CreedRecord {
  date: string
  creed: string
}

const key = (c: string) => c.toLowerCase().replace(/[^a-z]/g, '')
/** The list's own spelling for a stored creed, or null if it isn't one of the two. */
export function listCreed(value: string | null | undefined): string | null {
  if (!value) return null
  return LISTS.creed.find((c) => key(c) === key(value)) ?? null
}
export function otherCreed(value: string): string | null {
  const c = listCreed(value)
  return c ? LISTS.creed.find((x) => x !== c) ?? null : null
}

/** True when `earlier` falls in the calendar month just before `date` (YYYY-MM-DD). */
export function isPreviousMonth(earlier: string, date: string): boolean {
  const [y, m] = date.split('-').map(Number)
  const [py, pm] = earlier.split('-').map(Number)
  return (m === 1 ? py === y - 1 && pm === 12 : py === y && pm === m - 1)
}

export interface CreedAdvice {
  suggestion: string | null
  reference: string
  lastMonth: boolean
}
export function creedAdvice(date: string, previous: CreedRecord | null): CreedAdvice {
  if (!previous || !listCreed(previous.creed) || previous.date >= date)
    return { suggestion: null, reference: 'No previous creed reading recorded.', lastMonth: false }
  const creed = listCreed(previous.creed)!
  const lastMonth = isPreviousMonth(previous.date, date)
  return {
    suggestion: otherCreed(creed),
    reference: `${lastMonth ? 'Last month we did' : 'Previously used:'} ${creed} — ${formatServiceDate(previous.date)}.`,
    lastMonth,
  }
}
