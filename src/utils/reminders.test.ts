import { expect, it } from 'vitest'
import type { Reminder } from '../types/reminder'
import { todayIn } from './dateUtils'
import { indicator, sortedReminders } from './reminders'

it('keeps overdue and future items active across Manila midnight until approved', () => {
  const item = (reminder_date: string) => ({ reminder_date, status: 'pending' }) as Reminder
  const r = item('2026-12-20')
  expect(indicator(r, todayIn(undefined, new Date('2026-12-19T15:59:59Z')))).toBe('Upcoming')
  expect(indicator(r, todayIn(undefined, new Date('2026-12-19T16:00:00Z')))).toBe('Due today')
  expect(indicator(r, '2026-12-21')).toBe('Overdue')
  const approved: Reminder = { ...r, status: 'approved', approved_at: '2026-12-21T00:00:00Z' }
  const future = item('2027-01-01')
  expect(sortedReminders([future, approved, r])).toEqual({ active: [r, future], resolved: [approved] })
})
