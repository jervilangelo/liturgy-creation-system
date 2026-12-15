import type { ReviewItem, ReviewSection, ServiceReview } from '../types/serviceReview'
import { addDays, formatServiceDate, isSunday, todayIn, weekday } from './dateUtils'

export const DEFAULT_SECTIONS = [
  'Foundations Class',
  'Music',
  'Service Leading',
  'Thanksgiving Prayer',
  'Preaching',
  'Exhortation',
  'Other',
] as const

export const MEETING_TIME = '20:00'

const uid = () => crypto.randomUUID()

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
    sections: DEFAULT_SECTIONS.map((title) => ({ id: uid(), title, items: [{ id: uid(), text: '' }] })),
    status: 'draft',
    version: 0,
    updatedBy: null,
    finalizedAt: null,
    createdAt: null,
    updatedAt: null,
  }
}

/* ---------- editing operations (pure) ---------- */

export const newItem = (text = ''): ReviewItem => ({ id: uid(), text })
export const newSection = (title = ''): ReviewSection => ({ id: uid(), title, items: [newItem()] })

export function move<T>(list: T[], index: number, delta: number): T[] {
  const to = index + delta
  if (index < 0 || index >= list.length || to < 0 || to >= list.length) return list
  const next = [...list]
  const [x] = next.splice(index, 1)
  next.splice(to, 0, x)
  return next
}

export function updateSection(sections: ReviewSection[], id: string, change: Partial<ReviewSection>): ReviewSection[] {
  return sections.map((s) => (s.id === id ? { ...s, ...change } : s))
}

/** Sections and points that actually have content, in order (used for output and validation). */
export function filledSections(sections: ReviewSection[]) {
  return sections
    .map((s) => ({ ...s, title: s.title.trim(), items: s.items.filter((i) => i.text.trim()) }))
    .filter((s) => s.items.length > 0)
}

/* ---------- output ---------- */

const time12 = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number)
  if (Number.isNaN(h)) return ''
  return `${((h + 11) % 12) + 1}:${String(m || 0).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}

export const meetingLabel = (r: Pick<ServiceReview, 'meetingDate' | 'meetingTime'>) =>
  [r.meetingDate ? formatServiceDate(r.meetingDate) : '', r.meetingTime ? time12(r.meetingTime) : ''].filter(Boolean).join(', ')

/**
 * The minutes as plain text for Messenger: title, service date, attendees, then each
 * non-empty section with its points as bullets. Wording is kept exactly; multiline points
 * stay together under their bullet. No ids, metadata or empty sections.
 */
export function formatServiceReview(r: ServiceReview): string {
  const lines = ['Service Review', '', `Service Date: ${formatServiceDate(r.serviceDate)}`]
  const attendees = r.attendees.map((a) => a.trim()).filter(Boolean)
  if (attendees.length) lines.push(`Attendees: ${attendees.join(', ')}`)
  for (const s of filledSections(r.sections)) {
    lines.push('', s.title || 'Notes')
    for (const item of s.items) {
      const [first, ...rest] = item.text.trim().split(/\r?\n/)
      lines.push(`• ${first}`)
      for (const l of rest) lines.push(l.trim() ? `  ${l.trimEnd()}` : '')
    }
  }
  return lines.join('\n')
}

/** What blocks finalizing (drafts can be saved incomplete). */
export function finalizeProblems(r: ServiceReview): string[] {
  const problems: string[] = []
  if (!r.meetingDate) problems.push('meeting date')
  if (!r.meetingTime) problems.push('meeting time')
  if (!r.attendees.some((a) => a.trim())) problems.push('at least one attendee')
  if (filledSections(r.sections).length === 0) problems.push('at least one point in a section')
  return problems
}

/** Compares the editable content of two reviews (ignores ids of empty placeholders). */
export function sameContent(a: ServiceReview, b: ServiceReview): boolean {
  const pick = (r: ServiceReview) =>
    JSON.stringify([r.meetingDate, r.meetingTime, r.attendees, r.sections.map((s) => [s.title, s.items.map((i) => i.text)])])
  return pick(a) === pick(b)
}

/** "Dec 15, 2026, 8:42 PM" in Manila time. */
export const reviewStamp = (iso: string) =>
  new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(
    new Date(iso),
  )
