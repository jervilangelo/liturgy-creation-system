import { supabase } from '../lib/supabase'
import { liturgyRepository } from '../services/liturgyRepository'
import { fetchPassage } from '../services/scripture'
import { displaySongTitle, normalizeTitle, type Song } from '../../shared/songs'
import { formatServiceDate } from '../utils/dateUtils'
import { isNewSong, resolvedValue } from '../utils/fieldValues'
import type { FieldId, FieldValues } from '../types/liturgy'
import { checkScripture, parseVerses } from './content'
import { defaultsRepository, lyricsLibrary, type SourceSnapshot } from './repository'
import type { BulletinContent, SongContent } from './templates'

export const SONG_SLOTS = ['song1', 'song2', 'song3', 'song4', 'song5', 'song6', 'song7', 'cppSong1', 'cppSong2'] as const
const TEXT_FIELDS = ['callToWorship', 'scriptureReading', 'congregationalReading', 'sermon'] as const
const PEOPLE = ['preacher', 'serviceLeader', 'scriptureReader', 'musicLead', 'creed', 'exhortation'] as const

export interface Gathered {
  content: BulletinContent
  source: SourceSnapshot
  /** Liturgy Planning's template for the date, or null when no liturgy is saved. */
  liturgyTemplate: string | null
  notes: string[]
}

const dateText = (iso: string) => formatServiceDate(iso).replace(/^[A-Za-z]+,\s*/, '')
const shortDate = (iso: string) => dateText(iso).replace(/,\s*\d{4}$/, '')

/** Upcoming finalized sermons only: a schedule entry is never invented. */
async function upcomingSermons(after: string) {
  if (!supabase) return []
  const { data } = await supabase.from('liturgies').select('service_date,passages').gt('service_date', after).order('service_date').limit(4)
  return (data ?? [])
    .map((r) => ({ date: shortDate(r.service_date), passage: String((r.passages as Record<string, string> | null)?.sermon ?? '') }))
    .filter((r) => r.passage)
}

/**
 * Everything a new bulletin starts from, read-only: the finalized liturgy for the date, song
 * titles and attributions, saved lyrics, the congregational reading and recurring content.
 */
export async function gather(date: string, library: (title: string) => Song | undefined): Promise<Gathered> {
  const notes: string[] = []
  const saved = await liturgyRepository.get(date)
  if (!saved) notes.push('No finalized liturgy for this date yet: linked fields start empty.')
  const raw: FieldValues = saved ? { ...saved.songs, ...saved.passages, ...saved.assignments } : {}
  const values: Record<string, string> = {}
  for (const f of SONG_SLOTS) {
    const v = (raw[f as FieldId] ?? '').trim()
    // New CPP songs keep their typed title; SongList titles read in title case, as everywhere else.
    if (v) values[f] = isNewSong(f as FieldId, raw) ? v : displaySongTitle(library(v)?.title ?? v)
  }
  for (const f of TEXT_FIELDS) if (raw[f]) values[f] = raw[f]!.trim()
  for (const f of PEOPLE) {
    const v = resolvedValue(f as FieldId, raw)
    if (v) values[f] = v
  }
  values.sermonTitle = ''

  const songs: Record<string, SongContent> = {}
  await Promise.all(
    SONG_SLOTS.filter((s) => values[s]).map(async (slot) => {
      const title = values[slot]
      const saved = await lyricsLibrary.find(title).catch(() => [])
      const known = library(raw[slot as FieldId] ?? title)
      songs[slot] = {
        title,
        attribution: saved[0]?.attribution || (known?.author ? 'by ' + known.author : ''),
        lyrics: saved[0]?.lyrics ?? '',
      }
      if (!saved.length) notes.push(`No saved lyrics for “${title}” yet: paste or type them on its page.`)
    }),
  )

  let reading: BulletinContent['reading']
  const reference = values.congregationalReading
  if (reference && saved?.templateId !== 'creed') {
    try {
      const passage = await fetchPassage(reference)
      const verses = parseVerses(passage.text)
      const problem = checkScripture(reference, verses)
      if (problem) notes.push(problem)
      reading = { reference, verses, translation: passage.edition ?? 'ESV' }
    } catch (e) {
      notes.push(`Could not retrieve ${reference}: ${(e as Error).message} Paste the text on the reading page.`)
    }
  }
  const recurring = await defaultsRepository.get()
  const schedule = await upcomingSermons(date).catch(() => [])
  return {
    content: {
      date,
      dateText: dateText(date),
      liturgyTemplate: saved?.templateId ?? 'regular',
      values,
      songs,
      reading,
      creed: saved?.templateId === 'creed' ? { name: values.creed ?? 'Creed', text: '' } : undefined,
      recurring: { ...recurring, sermonSchedule: schedule.length ? schedule : recurring.sermonSchedule },
    },
    source: { values, liturgyVersion: saved?.version ?? null, importedAt: new Date().toISOString() },
    liturgyTemplate: saved?.templateId ?? null,
    notes,
  }
}

export const titleKey = (t: string) => normalizeTitle(t)
