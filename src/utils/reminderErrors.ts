type Failure = { code?: string; status?: number }
export function reminderError(operation: 'load' | 'save', failure: Failure) {
  const { code = '', status } = failure
  const action = operation === 'load' ? 'load reminders' : 'save this reminder'
  const safeCode = /^(?:[A-Z0-9]{5}|PGRST\d{3})$/.test(code) ? code : undefined
  console.warn('Reminder request failed', { operation, status, code: safeCode })
  if (['PGRST205', 'PGRST204', '42P01', '42703'].includes(code))
    return 'Reminder storage needs setup. Contact the app administrator.'
  if (status === 401 || ['PGRST301', 'PGRST303'].includes(code))
    return 'Your session may have expired. Sign in again to ' + action + '.'
  if (status === 403 || code === '42501') return 'This account does not have permission to ' + action + '.'
  if (status === 409 || ['23505', '40001', 'PGRST116'].includes(code))
    return 'Another editor changed this reminder. Cancel and reopen it to review their changes.'
  if (code.startsWith('22') || code.startsWith('23') || status === 400)
    return 'Check the reminder date, title and name, then retry.'
  if (status === 0) return 'Could not reach the reminder service. Check your connection and retry.'
  if (status === 429) return 'Too many requests. Wait a moment and retry.'
  return 'Unable to ' + action + ' right now. Please retry shortly.'
}
