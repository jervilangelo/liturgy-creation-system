import type { Reminder } from '../types/reminder'

export function indicator(r: Reminder, today: string) {
  if (r.status === 'approved') return 'Approved'
  return r.reminder_date === today ? 'Due today' : r.reminder_date < today ? 'Overdue' : 'Upcoming'
}
export function sortedReminders(rows: Reminder[]) {
  const active = rows
    .filter((r) => r.status === 'pending')
    .sort((a, b) => a.reminder_date.localeCompare(b.reminder_date))
  const resolved = rows
    .filter((r) => r.status === 'approved')
    .sort((a, b) => b.approved_at!.localeCompare(a.approved_at!))
  return { active, resolved }
}
