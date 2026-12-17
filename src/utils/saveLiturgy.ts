import { dedupeTitles, findCommunionSong, normalizeTitle } from '../../shared/songs'
import { FIELDS, templateFields } from '../config/templates'
import type { SavedLiturgy } from '../services/liturgyRepository'
import type { FieldId, FieldValues, LiturgyDraft, LiturgyTemplate } from '../types/liturgy'
import { resolvedValue, isGuestPreacher, isNewSong, songModeField } from './fieldValues'
import { formatLiturgy } from './formatLiturgy'

/** Applicable fields that block saving: empty, or a song no longer in the SongList. */
export function missingFields(
  template: LiturgyTemplate,
  values: FieldValues,
  isKnownSong: ((title: string) => boolean) | null,
): FieldId[] {
  return templateFields(template).flatMap((id): FieldId[] => {
    const value = resolvedValue(id, values)
    // A guest preacher is chosen but not named yet: point at the name input.
    if (!value) return id === 'preacher' && isGuestPreacher(values) ? ['guestPreacher'] : [id]
    // A new CPP song is typed in and need not be in the SongList.
    return FIELDS[id].kind === 'song' && !isNewSong(id, values) && isKnownSong !== null && !isKnownSong(value) ? [id] : []
  })
}

const pick = (values: FieldValues, ids: FieldId[]): FieldValues =>
  Object.fromEntries(ids.filter((id) => values[id]?.trim()).map((id) => [id, values[id]!.trim()]))

/** Builds the record to save; keeps createdAt and flags songs removed after a confirmed sync. */
export function buildSavedLiturgy(
  draft: LiturgyDraft,
  template: LiturgyTemplate,
  libraryTitles: string[],
  existing: SavedLiturgy | null,
  now = new Date(),
): SavedLiturgy {
  const ids = templateFields(template)
  const songIds = ids.filter((id) => FIELDS[id].kind === 'song')
  const passageIds = ids.filter((id) => FIELDS[id].kind === 'text')
  const assignmentIds = ids.filter((id) => FIELDS[id].kind === 'select')
  if (isGuestPreacher(draft.values)) assignmentIds.push('guestPreacher')

  // A new CPP song updates Last Sung only if the SongList already has it; otherwise it is skipped.
  const known = new Map(libraryTitles.map((t) => [normalizeTitle(t), t]))
  const songs = songIds.flatMap((id) => {
    const title = draft.values[id]!.trim()
    if (!isNewSong(id, draft.values)) return [title]
    const match = known.get(normalizeTitle(title))
    return match ? [match] : []
  })
  if (template.id === 'communion') {
    const communion = findCommunionSong(libraryTitles)
    if (communion) songs.push(communion)
  }
  const sheetSongs = dedupeTitles(songs)
  const included = new Set(sheetSongs.map(normalizeTitle))

  const previouslyConfirmed = existing?.date === draft.date ? existing.sync.confirmedSongs : []
  const reconciliation = dedupeTitles([
    ...(existing?.reconciliation ?? []),
    ...previouslyConfirmed,
  ]).filter((t) => !included.has(normalizeTitle(t)))

  const timestamp = now.toISOString()
  const unchangedSongs =
    !!existing && existing.sync.status === 'synced' && sameTitles(existing.sheetSongs, sheetSongs)

  return {
    id: draft.date,
    date: draft.date,
    templateId: template.id,
    songs: pick(draft.values, [...songIds, ...songIds.flatMap((id) => (isNewSong(id, draft.values) ? [songModeField(id)!] : []))]),
    passages: pick(draft.values, passageIds),
    assignments: pick(draft.values, assignmentIds),
    sheetSongs,
    text: formatLiturgy(template, draft.date, draft.values),
    createdAt: existing?.createdAt ?? timestamp,
    updatedAt: timestamp,
    version: existing?.version ?? 1,
    sync: unchangedSongs
      ? existing.sync
      : { status: 'pending', confirmedSongs: existing?.sync.confirmedSongs.filter((t) => included.has(normalizeTitle(t))) ?? [] },
    reconciliation,
  }
}

function sameTitles(a: string[], b: string[]) {
  const key = (x: string[]) => x.map(normalizeTitle).sort().join('\n')
  return key(a) === key(b)
}
