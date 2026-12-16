import { formatServiceDate, parseIsoDate } from './dateUtils'
import type { ServiceReview } from '../types/serviceReview'

const known = /^(Foundations Class|Music|Service Leading|Thanksgiving Prayer|Preaching|Exhortation|Communion|Congregational Prayer and Praise|Other)$/i
const marker = /^(?:[-*+•–]|\d+[.)])\s+/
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

function heading(line: string, boundary: boolean, followed: boolean) {
  const title = line.replace(/^#{1,6}\s+/, '').replace(/^(?:\d+|[IVX]+)[.)]\s+/, '')
    .replace(/\*\*|__/g, '').replace(/:$/, '').trim()
  if (!title || title.length > 90 || /^[-+•*]\s/.test(line)) return ''
  if (/^#{1,6}\s|^(\*\*|__).+\1:?$/.test(line) || known.test(title)) return title
  if (!boundary || !followed || /[.!?;,]$/.test(title)) return ''
  const words = title.split(/\s+/)
  const titleCase = words.every((w) => /^[\p{Lu}\d]/u.test(w) || /^(and|of|the|for|to|in|&|on)$/.test(w))
  return line.endsWith(':') || (words.length <= 9 && titleCase) ? title : ''
}

export interface MOMSection { title: string; points: string[] }

/** Derived only. Never write a normalized document over the author's original. */
export function parseMOM(raw: string) {
  const lines = raw.split(/\r\n?|\n/)
  let dateText = ''
  let attendees: string[] = []
  const lead: string[] = []
  const sections: MOMSection[] = []
  let section: MOMSection | undefined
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
      sections.push(section)
      list = false
    } else if (!section) lead.push(lines[i])
    else {
      const points = section.points
      const prev = points.at(-1)
      const marked = marker.test(line)
      if (marked) list = true
      if (prev && !marked && !boundary && (list || /^\s/.test(lines[i]) || !/[.!?”’)]$/.test(prev))) {
        points[points.length - 1] += '\n' + lines[i]
      } else points.push(line.replace(/^[-*+•–]\s+/, ''))
    }
    boundary = false
  }
  return { raw, dateText, date: dateOf(dateText), attendees, lead: lead.join('\n').trim(), sections }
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
