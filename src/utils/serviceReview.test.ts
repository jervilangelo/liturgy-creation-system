import { describe, expect, it } from 'vitest'
import type { ServiceReview } from '../types/serviceReview'
import {
  filledSections,
  finalizeProblems,
  formatServiceReview,
  lastCompletedSunday,
  meetingDateFor,
  meetingLabel,
  move,
  newReview,
} from './serviceReview'

// Manila is UTC+8.
const manila = (iso: string) => new Date(`${iso}+08:00`)

describe('service review dates (Asia/Manila)', () => {
  it('Monday → the Sunday just past; meeting is that Monday', () => {
    expect(lastCompletedSunday(manila('2026-12-14T09:00:00'))).toBe('2026-12-13')
    expect(meetingDateFor('2026-12-13')).toBe('2026-12-14')
  })
  it('Saturday → the previous Sunday', () => {
    expect(lastCompletedSunday(manila('2026-12-19T22:00:00'))).toBe('2026-12-13')
  })
  it('Sunday morning → last week; Sunday afternoon → today', () => {
    expect(lastCompletedSunday(manila('2026-12-20T10:00:00'))).toBe('2026-12-13')
    expect(lastCompletedSunday(manila('2026-12-20T14:00:00'))).toBe('2026-12-20')
  })
  it('uses Manila, not UTC (Sunday 23:30 UTC is already Monday in Manila)', () => {
    expect(lastCompletedSunday(new Date('2026-12-13T23:30:00Z'))).toBe('2026-12-13')
  })
})

const sample = (): ServiceReview => ({
  ...newReview('2026-12-06'),
  attendees: ['Pastor Kim', 'Jherwin', 'Errol'],
  sections: [
    { id: 'a', title: 'Foundations Class', items: [{ id: '1', text: 'Clear explanation of the Apocrypha.' }, { id: '2', text: '  ' }] },
    { id: 'b', title: 'Music', items: [{ id: '3', text: '' }] },
    { id: 'c', title: 'Preaching', items: [{ id: '4', text: 'Strong conclusion.\nThe team emphasized clarity.' }] },
    { id: 'd', title: 'Carol Sunday Scripture Readers', items: [{ id: '5', text: 'Wait until the congregation has settled.' }] },
  ],
})

describe('formatServiceReview', () => {
  it('produces clean plain text without empty sections, ids or metadata', () => {
    expect(formatServiceReview(sample())).toBe(
      [
        'Service Review',
        '',
        'Service Date: December 6, 2026',
        'Attendees: Pastor Kim, Jherwin, Errol',
        '',
        'Foundations Class',
        '• Clear explanation of the Apocrypha.',
        '',
        'Preaching',
        '• Strong conclusion.',
        '  The team emphasized clarity.',
        '',
        'Carol Sunday Scripture Readers',
        '• Wait until the congregation has settled.',
      ].join('\n'),
    )
  })
  it('keeps wording exactly (no rewriting)', () => {
    const text = 'Primary comment was that the material focused heavily on John Calvin’s life rather than his doctrines.'
    const r = { ...sample(), sections: [{ id: 'x', title: 'Foundations Class', items: [{ id: 'y', text }] }] }
    expect(formatServiceReview(r)).toContain(`• ${text}`)
  })
})

describe('editing helpers', () => {
  it('starts with the seven default sections and Monday 8:00 PM', () => {
    const r = newReview('2026-12-13')
    expect(r.sections.map((s) => s.title)).toEqual(['Foundations Class', 'Music', 'Service Leading', 'Thanksgiving Prayer', 'Preaching', 'Exhortation', 'Other'])
    expect(meetingLabel(r)).toBe('December 14, 2026, 8:00 PM')
    expect(new Set(r.sections.map((s) => s.id)).size).toBe(7)
  })
  it('moves items within bounds', () => {
    expect(move(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c'])
    expect(move(['a', 'b', 'c'], 2, 1)).toEqual(['a', 'b', 'c'])
  })
  it('reports what blocks finalizing', () => {
    expect(finalizeProblems(newReview('2026-12-13'))).toEqual(['at least one attendee', 'at least one point in a section'])
    expect(finalizeProblems(sample())).toEqual([])
    expect(filledSections(sample().sections).map((s) => s.title)).toEqual(['Foundations Class', 'Preaching', 'Carol Sunday Scripture Readers'])
  })
})
