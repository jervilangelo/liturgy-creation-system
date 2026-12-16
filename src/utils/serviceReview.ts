import type { ServiceReview } from '../types/serviceReview'
import { addDays, formatServiceDate, isSunday, todayIn, weekday } from './dateUtils'

export const MEETING_TIME = '20:00'

/** Hour (0–23) right now in Manila. */
function manilaHour(now: Date): number {
  return Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', hour: 'numeric', hourCycle: 'h23' }).format(now))
}

/**
 * The most recent Sunday whose service is over, in Manila time: on Monday–Saturday the
 * Sunday just past; on Sunday itself, today once the service is over (from 1:00 PM),
 * otherwise the Sunday before.
 */
export function lastCompletedSunday(now = new Date()): string {
  const today = todayIn('Asia/Manila', now)
  if (isSunday(today)) return manilaHour(now) >= 13 ? today : addDays(today, -7)
  return addDays(today, -weekday(today))
}

/** The review meeting is held the Monday after the service, at 8:00 PM. */
export const meetingDateFor = (serviceDate: string) => addDays(serviceDate, 1)

export function newReview(serviceDate: string): ServiceReview {
  return {
    serviceDate,
    meetingDate: meetingDateFor(serviceDate),
    meetingTime: MEETING_TIME,
    attendees: [],
    content: '',
    status: 'draft',
    version: 0,
    updatedBy: null,
    finalizedAt: null,
    createdAt: null,
    updatedAt: null,
  }
}

const time12 = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number)
  if (Number.isNaN(h)) return ''
  return `${((h + 11) % 12) + 1}:${String(m || 0).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}

export const meetingLabel = (r: Pick<ServiceReview, 'meetingDate' | 'meetingTime'>) =>
  [r.meetingDate ? formatServiceDate(r.meetingDate) : '', r.meetingTime ? time12(r.meetingTime) : ''].filter(Boolean).join(', ')

/** Recover local drafts saved by the previous editor, matching the SQL backfill. */
export function restoreReview(r: ServiceReview & { sections?: { title: string; items: { text: string }[] }[] }): ServiceReview {
  if (typeof r.content === 'string') return r
  const { sections = [], ...review } = r
  const content = sections.map(({ title, items }) => {
    const bullets = items.filter((item) => item.text.trim()).map((item) => '• ' + item.text)
    return [title, ...bullets].filter(Boolean).join('\n')
  }).filter((section) => section.trim()).join('\n\n')
  return { ...review, content }
}

/** What blocks finalizing (drafts can be saved incomplete). */
export function finalizeProblems(r: ServiceReview): string[] {
  const problems: string[] = []
  if (!r.meetingDate) problems.push('meeting date')
  if (!r.meetingTime) problems.push('meeting time')
  if (!r.attendees.some((a) => a.trim())) problems.push('at least one attendee')
  if (!r.content.trim()) problems.push('meeting minutes')
  return problems
}

export function sameContent(a: ServiceReview, b: ServiceReview): boolean {
  return a.meetingDate === b.meetingDate && a.meetingTime === b.meetingTime && a.content === b.content &&
    a.attendees.length === b.attendees.length && a.attendees.every((name, i) => name === b.attendees[i])
}

/** "Dec 15, 2026, 8:42 PM" in Manila time. */
export const reviewStamp = (iso: string) =>
  new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(
    new Date(iso),
  )
