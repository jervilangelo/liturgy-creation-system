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

/** The mode field of a CPP song that can be a new song typed in rather than a SongList choice. */
export const songModeField = (id: FieldId): FieldId | undefined =>
  id === 'cppSong1' ? 'cppSong1Mode' : id === 'cppSong2' ? 'cppSong2Mode' : undefined

/** A new CPP song: its title is kept exactly as typed and need not be in the SongList. */
export function isNewSong(id: FieldId, values: FieldValues): boolean {
  const mode = songModeField(id)
  return !!mode && values[mode] === 'new'
}
