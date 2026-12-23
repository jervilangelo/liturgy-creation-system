import { formatServiceDate, parseIsoDate } from './dateUtils'
import { headingText, knownHeading } from './momHeadings'
import type { ServiceReview } from '../types/serviceReview'

/** Bullets and numbering that start a feedback point (bullets are dropped, numbers kept). */
const marker = /^(?:[-*+•●○◦▪■□·➢➤✓–]|\d+[.)]|[a-z][.)])\s+/
const bullet = /^[-*+•●○◦▪■□·➢➤✓–]\s+/
const months = 'January February March April May June July August September October November December'.toLowerCase().split(' ')

function dateOf(text: string) {
  if (parseIsoDate(text)) return text
  const parts = /^([a-z]+)\.?\s+(\d{1,2}),?\s+(\d{4})$/i.exec(text)
  if (!parts) return null
  const name = parts[1].toLowerCase()
  const month = months.findIndex((m) => name === m || name === m.slice(0, 3)) + 1
  const iso = [parts[3], String(month).padStart(2, '0'), parts[2].padStart(2, '0')].join('-')
  return parseIsoDate(iso) ? iso : null
}

/**
 * Whether a line is a section heading, and its clean title.
 * - A line that is exactly a known liturgy element or ministry category (in any common pasted
 *   form: "III. PRAYER OF THANKSGIVING:", "**Sermon**", "- Foundations Class", "## Other Matters")
 *   is always a heading, even without a blank line before it, so it can never become a point of the
 *   section above. A sentence that merely mentions one is not.
 * - Other (custom) headings need reliable formatting: markdown or bold anywhere, or a short
 *   title-case line / a line ending in ":" after a blank line and followed by content.
 */
function heading(line: string, boundary: boolean, followed: boolean): string {
  const known = knownHeading(line)
  if (known) return known
  const title = headingText(line)
  if (!title || title.length > 90 || /^[-+•*●○◦▪·]\s/.test(line)) return ''
  if (/^#{1,6}\s|^(\*\*|__).+\1:?$/.test(line)) return title
  if (!boundary || !followed || /[.!?;,]$/.test(title)) return ''
  const words = title.split(/\s+/)
  const titleCase = words.every((w) => /^[\p{Lu}\d]/u.test(w) || /^(and|of|the|for|to|in|&|on)$/.test(w))
  return line.trim().endsWith(':') || (words.length <= 9 && titleCase) ? title : ''
}

export interface MOMSection { title: string; points: string[] }
/** Where each section's heading and points sit in the raw text (0-based line ranges, inclusive). */
export interface MOMLayout { heading: number; points: [number, number][] }

/** Derived only. Never write a normalized document over the author's original. */
export function parseMOM(raw: string) {
  const lines = raw.split(/\r\n?|\n/)
  let dateText = ''
  let attendees: string[] = []
  const lead: string[] = []
  const sections: MOMSection[] = []
  const layout: MOMLayout[] = []
  let section: MOMSection | undefined
  let place: MOMLayout | undefined
  let boundary = true
  let list = false
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim()
    if (!line) {
      boundary = true
      if (!section) lead.push('')
      continue
    }
    const meta = /^(Service Date|Attendees)\s*:\s*(.+)$/i.exec(line)
    if (meta && !section) {
      if (/^service/i.test(meta[1]) && !dateText) { dateText = meta[2]; boundary = true; continue }
      if (/^attendees/i.test(meta[1]) && !attendees.length) {
        attendees = meta[2].split(',').map((n) => n.trim()).filter(Boolean)
        if (attendees.length) { boundary = true; continue }
      }
    }
    const title = heading(line, boundary, !!lines[i + 1]?.trim())
    if (title) {
      section = { title, points: [] }
      place = { heading: i, points: [] }
      sections.push(section)
      layout.push(place)
      list = false
    } else if (!section) lead.push(lines[i])
    else {
      const points = section.points
      const prev = points.at(-1)
      const marked = marker.test(line)
      if (marked) list = true
      // A line continues the previous point when it is indented (a nested point), or follows it
      // directly in a list, or the previous point hasn't ended its sentence yet.
      if (prev && !boundary && (/^\s/.test(lines[i]) || (!marked && (list || !/[.!?”’)]$/.test(prev))))) {
        points[points.length - 1] += '\n' + lines[i]
        place!.points[place!.points.length - 1][1] = i
      } else {
        points.push(line.replace(bullet, ''))
        place!.points.push([i, i])
      }
    }
    boundary = false
  }
  return { raw, dateText, date: dateOf(dateText), attendees, lead: lead.join('\n').trim(), sections, layout }
}

export type Minutes = ReturnType<typeof parseMOM>
export const dateProblem = (mom: Minutes, date: string) => !!mom.dateText && mom.date !== date
export const pointText = (point: string) => /^\d+[.)]\s/.test(point) ? point : '• ' + point
export const sectionText = (s: MOMSection) => [s.title, ...s.points.map(pointText)].join('\n')

export function formatMOM(review: ServiceReview, mom = parseMOM(review.content)) {
  const names = mom.attendees.length ? mom.attendees : review.attendees
  const header = ['Service Date: ' + (mom.dateText || formatServiceDate(review.serviceDate))]
  if (names.length) header.push('Attendees: ' + names.join(', '))
  return [header.join('\n'), mom.lead, ...mom.sections.map(sectionText)].filter(Boolean).join('\n\n')
}

// ---- corrections: small edits to the raw text, so the original stays the only saved record ----

const lineBreak = (raw: string) => (raw.includes('\r\n') ? '\r\n' : '\n')
function edit(raw: string, fn: (lines: string[]) => void): string {
  const nl = lineBreak(raw)
  const lines = raw.split(/\r\n?|\n/)
  fn(lines)
  return lines.join(nl)
}
/** A heading line that reads back as exactly this title: known titles as written, others marked "##". */
export const headingLine = (title: string) => (knownHeading(title) ? headingText(title) : '## ' + headingText(title))
/** Renames a section: its heading line becomes the new title. */
export const renameSection = (raw: string, mom: Minutes, index: number, title: string) =>
  edit(raw, (l) => { l[mom.layout[index].heading] = headingLine(title) })
/** Makes a point the heading of a new section; the points after it move with it. */
export const promotePoint = (raw: string, mom: Minutes, index: number, point: number) =>
  edit(raw, (l) => {
    const [start, end] = mom.layout[index].points[point]
    l.splice(start, end - start + 1, '', headingLine(l.slice(start, end + 1).join(' ').trim()))
  })
/** Merges a section into the one above it: its heading line (and a blank line before it) is removed. */
export const mergeWithPrevious = (raw: string, mom: Minutes, index: number) =>
  edit(raw, (l) => {
    const h = mom.layout[index].heading
    const blank = h > 0 && l[h - 1].trim() === '' ? 1 : 0
    l.splice(h - blank, 1 + blank)
  })
/** Removes a feedback point. */
export const removePoint = (raw: string, mom: Minutes, index: number, point: number) =>
  edit(raw, (l) => {
    const [start, end] = mom.layout[index].points[point]
    l.splice(start, end - start + 1)
  })
/** Moves a feedback point to the end of another section. */
export function movePoint(raw: string, mom: Minutes, index: number, point: number, to: number): string {
  return edit(raw, (l) => {
    const [start, end] = mom.layout[index].points[point]
    const moved = l.slice(start, end + 1)
    const target = mom.layout[to]
    const last = target.points.at(-1)?.[1] ?? target.heading
    if (to > index) {
      l.splice(last + 1, 0, ...moved)
      l.splice(start, end - start + 1)
    } else {
      l.splice(start, end - start + 1)
      l.splice(last + 1, 0, ...moved)
    }
  })
}
/** Adds an empty section at the end. */
export const addSection = (raw: string, title: string) => raw.replace(/\s*$/, '') + (raw.trim() ? lineBreak(raw).repeat(2) : '') + headingLine(title) + lineBreak(raw)
