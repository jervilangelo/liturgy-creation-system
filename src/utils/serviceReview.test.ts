import { describe, expect, it } from 'vitest'
import {
  restoreReview,
  finalizeProblems,
  sameContent,
  lastCompletedSunday,
  meetingDateFor,
  meetingLabel,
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

describe('plain-text minutes', () => {
  const review = newReview('2026-12-13')
  it('starts blank with Monday 8:00 PM', () => {
    expect(review.content).toBe('')
    expect(meetingLabel(review)).toBe('December 14, 2026, 8:00 PM')
  })

  it('preserves legacy headings, order and multiline points in local backups', () => {
    const legacy = {
      ...review,
      sections: [
        { title: 'Music', items: [{ text: '  One\n  two' }, { text: ' ' }, { text: 'Ámen!' }] },
        { title: 'Other', items: [{ text: '✓' }] },
      ],
    }
    Reflect.deleteProperty(legacy, 'content')
    expect(restoreReview(legacy)).toEqual({ ...review, content: 'Music\n•   One\n  two\n• Ámen!\n\nOther\n• ✓' })
  })

  it('honors plain text even if old sections are still present', () => {
    const r = { ...review, sections: [{ title: 'Old', items: [] }] }
    expect(restoreReview(r).content).toBe('')
  })

  it('tracks whitespace and meeting details as changes', () => {
    expect(sameContent(review, { ...review, content: '\n' })).toBe(false)
    expect(sameContent(review, { ...review, meetingTime: '19:00' })).toBe(false)
    expect(sameContent(review, { ...review, version: 2 })).toBe(true)
  })

  it('requires nonblank minutes and meeting information to finalize', () => {
    expect(finalizeProblems({ ...review, content: ' \n' })).toEqual(['at least one attendee', 'meeting minutes'])
    expect(finalizeProblems({ ...review, attendees: ['Kim'], content: 'Notes' })).toEqual([])
  })
})
