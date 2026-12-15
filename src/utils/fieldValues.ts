import { GUEST_PREACHER } from '../config/assignments'
import type { FieldId, FieldValues } from '../types/liturgy'

/**
 * The value a field stands for in every output: trimmed, and for Preacher the guest's own
 * name when "Guest Preacher (Custom)" is chosen (empty until that name is typed).
 */
export function resolvedValue(id: FieldId, values: FieldValues): string {
  const raw = (values[id] ?? '').trim()
  if (id === 'preacher' && raw === GUEST_PREACHER) return (values.guestPreacher ?? '').trim()
  return raw
}

export const isGuestPreacher = (values: FieldValues) => (values.preacher ?? '').trim() === GUEST_PREACHER
