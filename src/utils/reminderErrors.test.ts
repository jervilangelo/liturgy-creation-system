import { expect, it, vi } from 'vitest'
import { reminderError } from './reminderErrors'
it('distinguishes setup, network, session, grants, validation, conflict and service errors without leaking details', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  try {
    const messages = [
      { code: 'PGRST205' },
      { status: 0 },
      { status: 401 },
      { code: '42501' },
      { code: '23514' },
      { code: '40001' },
      { status: 503 },
    ].map((f) => reminderError('save', f))
    expect(new Set(messages).size).toBe(messages.length)
    expect(reminderError('load', { code: 'private record details' })).not.toContain('private')
    expect(JSON.stringify(warn.mock.calls)).not.toContain('private')
  } finally {
    warn.mockRestore()
  }
})
