export type ReminderFields = {
  title: string
  description: string
  reminder_date: string
  created_by: string
}
export type Reminder = ReminderFields & {
  id: string
  created_at: string
  updated_at: string
  version: number
  status: 'approved' | 'pending'
  approved_by: string | null
  approved_at: string | null
  resolution_note: string | null
}
export type ReminderPatch = Partial<
  Omit<ReminderFields, 'created_by'> & Pick<Reminder, 'approved_by' | 'status' | 'resolution_note'>
> & { version: number }
