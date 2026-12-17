import { COMMUNION_SONG, findCommunionSong, normalizeTitle } from '../../shared/songs'
import { FIELDS, TEMPLATES } from '../config/templates'
import type { SavedLiturgy } from '../services/liturgyRepository'
import { addDays, formatServiceDate, weekday, parseIsoDate } from './dateUtils'

export function orderedSongs(record: Pick<SavedLiturgy, 'songs' | 'templateId' | 'sheetSongs'>) {
  const list: { title: string; role: string; key: string }[] = []
  for (const block of TEMPLATES[record.templateId].blocks)
    for (const line of block.lines) {
      if (line.type === 'field' && FIELDS[line.field].kind === 'song') {
        const title = record.songs[line.field]
        if (title) list.push({ title, role: line.label, key: normalizeTitle(title) })
      } else if (line.type === 'fixed' && line.text.startsWith('Communion Song:')) {
        const title = findCommunionSong(record.sheetSongs) ?? COMMUNION_SONG
        list.push({ title, role: 'Communion Song', key: normalizeTitle(title) })
      }
    }
  return list
}

export type Assignment = { leader: string; instruments: string; backups: string }
export type Services = Record<string, Assignment>
export const heading = 'ECCM Music Team Schedule'
export const lines = [
  ['leader', 'Leader'],
  ['instruments', 'Guitar/Piano'],
  ['backups', 'Backups'],
] as const
export function monthStep(month: string, step: number) {
  const date = new Date(month + '-01T00:00:00Z')
  date.setUTCMonth(date.getUTCMonth() + step)
  return date.toISOString().slice(0, 7)
}
export function emptySchedule(month: string): Services {
  const first = month + '-01'
  if (!parseIsoDate(first)) throw new Error('Invalid schedule month')
  const rows: Services = {}
  for (let day = addDays(first, (7 - weekday(first)) % 7); day.startsWith(month + '-'); day = addDays(day, 7)) {
    rows[day] = { leader: '', instruments: '', backups: '' }
  }
  return rows
}
export function scheduleText(rows: Services) {
  return [
    heading,
    ...Object.keys(rows)
      .sort()
      .map((day) =>
        [formatServiceDate(day), ...lines.map(([id, label]) => (label + ': ' + rows[day][id]).trimEnd())].join(
          '\n',
        ),
      ),
  ].join('\n\n')
}
export function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
