import { expect, it } from 'vitest'
import { dateProblem, formatMOM, parseMOM } from './parseMOM'
import { newReview } from './serviceReview'

it.each(['Dec 6, 2026','December 6, 2026','2026-12-06'])('recognizes %s without device timezone conversion', (date) => {
  const raw = 'Service Date: ' + date + '\r\nAttendees: JP, Kim, María\r\n\r\nMusic\r\nGood timing.\r\nWell done!'
  const m = parseMOM(raw)
  expect(m.attendees).toEqual(['JP','Kim','María'])
  expect(m.sections).toEqual([{ title:'Music', points:['Good timing.', 'Well done!'] }])
  expect(dateProblem(m,'2026-12-06')).toBe(false)
  expect(dateProblem(m,'2026-12-13')).toBe(true)
  expect(m.raw).toBe(raw)
})
it('preserves custom headings, ordered points and continuations', () => {
  const m = parseMOM('Intro.\n\nCarol Sunday Songs\n• First.\n  Keep this.\n- Second.\n\n\n## Carol Sunday Scripture Readers:\n1. Read.\n2. Wait.\n\n3. Special Events\nA long thought\ncontinues here.')
  expect(m.lead).toBe('Intro.')
  expect(m.sections.map(s=>s.title)).toEqual(['Carol Sunday Songs','Carol Sunday Scripture Readers','Special Events'])
  expect(m.sections.map(s=>s.points)).toEqual([['First.\n  Keep this.', 'Second.'],['1. Read.', '2. Wait.'],['A long thought\ncontinues here.']])
})
it('keeps short comments, punctuation and historical text', () => {
  const r = { ...newReview('2026-12-06'), attendees:['Kim'], content:'**Preaching**\nBro. JP said “Good.”\nNice!\nBetter next time.\n\nBaptism:\nPray.' }
  expect(formatMOM(r)).toBe('Service Date: December 6, 2026\nAttendees: Kim\n\nPreaching\n• Bro. JP said “Good.”\n• Nice!\n• Better next time.\n\nBaptism\n• Pray.')
})
it.each(['', 'Some text.\nNo headings.', '##', '• No title', 'Thank you\nfor your help.'])('retains ambiguous text %s', raw => {
  expect(parseMOM(raw).lead).toBe(raw)
  expect(parseMOM(raw).sections).toEqual([])
})
it('blocks malformed dates and supports missing metadata', () => {
  expect(dateProblem(parseMOM('Service Date: 2025-02-29'),'2026-12-06')).toBe(true)
  expect(dateProblem(parseMOM('Other\nA note.'),'2026-12-06')).toBe(false)
})
