import { supabase } from '../lib/supabase'
import type { Json } from '../types/database'
import { readEditorName } from '../collab/identity'
import { normalizeTitle } from '../../shared/songs'
import { DEFAULT_RECURRING, type RecurringContent } from './defaults'
import type { BulletinDoc, TemplateId } from './model'

/** The liturgy values a bulletin was filled from, to tell later changes from manual edits. */
export interface SourceSnapshot {
  values: Record<string, string>
  liturgyVersion: number | null
  importedAt: string
}
export interface SavedBulletin {
  id: string | null
  serviceDate: string
  templateId: TemplateId
  document: BulletinDoc
  source: SourceSnapshot
  version: number
  updatedAt: string | null
  /** Where it is stored: on the server, or only on this device until the tables exist. */
  storage: 'server' | 'device'
}
export class BulletinConflictError extends Error {
  constructor() {
    super('Someone else saved this bulletin. Reload to see their version before saving again.')
  }
}

const LOCAL = 'eccm.bulletins.v1'
const local = (): Record<string, SavedBulletin> => {
  try {
    return JSON.parse(localStorage.getItem(LOCAL) ?? '{}')
  } catch {
    return {}
  }
}
const writeLocal = (all: Record<string, SavedBulletin>) => localStorage.setItem(LOCAL, JSON.stringify(all))
const key = (date: string, t: string) => date + ':' + t
/** The tables are not there yet (migration not applied): keep working on this device. */
const missingTable = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === 'PGRST205' || e.code === '42P01' || /relation .* does not exist|could not find the table/i.test(e.message ?? ''))

type Row = {
  id: string
  service_date: string
  template_id: string
  document: Json
  source: Json
  version: number
  updated_at: string
}
const fromRow = (r: Row): SavedBulletin => ({
  id: r.id,
  serviceDate: r.service_date,
  templateId: r.template_id as TemplateId,
  document: r.document as unknown as BulletinDoc,
  source: r.source as unknown as SourceSnapshot,
  version: r.version,
  updatedAt: r.updated_at,
  storage: 'server',
})

export const bulletinRepository = {
  async get(date: string, templateId: TemplateId): Promise<SavedBulletin | null> {
    if (supabase) {
      const { data, error } = await supabase.from('bulletins').select('*').eq('service_date', date).eq('template_id', templateId).maybeSingle()
      if (!error) return data ? fromRow(data) : null
      if (!missingTable(error)) throw new Error(error.message)
    }
    return local()[key(date, templateId)] ?? null
  },

  async list(): Promise<{ serviceDate: string; templateId: TemplateId; updatedAt: string | null; storage: 'server' | 'device' }[]> {
    const device = Object.values(local()).map((b) => ({ serviceDate: b.serviceDate, templateId: b.templateId, updatedAt: b.updatedAt, storage: 'device' as const }))
    if (supabase) {
      const { data, error } = await supabase.from('bulletins').select('service_date,template_id,updated_at').order('service_date', { ascending: false }).limit(60)
      if (!error)
        return [...data.map((r) => ({ serviceDate: r.service_date, templateId: r.template_id as TemplateId, updatedAt: r.updated_at, storage: 'server' as const })), ...device]
      if (!missingTable(error)) throw new Error(error.message)
    }
    return device.sort((a, b) => b.serviceDate.localeCompare(a.serviceDate))
  },

  /** Saves against the version this editor loaded; a newer save elsewhere is a conflict, never overwritten. */
  async save(b: SavedBulletin): Promise<SavedBulletin> {
    const by = readEditorName()
    if (supabase && b.storage === 'server') {
      const document = b.document as unknown as Json
      const source = b.source as unknown as Json
      if (b.id) {
        const { data, error } = await supabase
          .from('bulletins')
          .update({ document, source, version: b.version + 1, template_version: b.document.templateVersion, updated_by: by })
          .eq('id', b.id)
          .eq('version', b.version)
          .select()
        if (error) throw new Error(error.message)
        if (!data.length) throw new BulletinConflictError()
        return fromRow(data[0])
      }
      const { data, error } = await supabase
        .from('bulletins')
        .insert({ service_date: b.serviceDate, template_id: b.templateId, template_version: b.document.templateVersion, document, source, updated_by: by })
        .select()
        .single()
      if (error?.code === '23505') throw new BulletinConflictError()
      if (!error) return fromRow(data)
      if (!missingTable(error)) throw new Error(error.message)
    }
    const all = local()
    const saved: SavedBulletin = { ...b, version: b.version + 1, updatedAt: new Date().toISOString(), storage: 'device' }
    all[key(b.serviceDate, b.templateId)] = saved
    writeLocal(all)
    return saved
  },

  async remove(b: SavedBulletin) {
    if (supabase && b.id) {
      const { error } = await supabase.from('bulletins').delete().eq('id', b.id)
      if (error && !missingTable(error)) throw new Error(error.message)
    }
    const all = local()
    delete all[key(b.serviceDate, b.templateId)]
    writeLocal(all)
  },

  /** Where a new bulletin would be stored right now. */
  async storage(): Promise<'server' | 'device'> {
    if (!supabase) return 'device'
    const { error } = await supabase.from('bulletins').select('id').limit(1)
    return error && missingTable(error) ? 'device' : 'server'
  },
}

const DEFAULTS_LOCAL = 'eccm.bulletin-defaults.v1'
export const defaultsRepository = {
  async get(): Promise<RecurringContent> {
    if (supabase) {
      const { data, error } = await supabase.from('bulletin_defaults').select('value').eq('key', 'recurring').maybeSingle()
      if (!error && data) return { ...DEFAULT_RECURRING, ...(data.value as object) } as RecurringContent
      if (!error || !missingTable(error)) return DEFAULT_RECURRING
    }
    try {
      return { ...DEFAULT_RECURRING, ...JSON.parse(localStorage.getItem(DEFAULTS_LOCAL) ?? '{}') }
    } catch {
      return DEFAULT_RECURRING
    }
  },
  /** Only after the user confirms: future bulletins start from this; saved ones are untouched. */
  async set(value: RecurringContent) {
    if (supabase) {
      const { error } = await supabase.from('bulletin_defaults').upsert({ key: 'recurring', value: value as unknown as Json, updated_by: readEditorName() })
      if (!error) return
      if (!missingTable(error)) throw new Error(error.message)
    }
    localStorage.setItem(DEFAULTS_LOCAL, JSON.stringify(value))
  },
}

export interface SavedLyrics {
  title: string
  arrangement: string
  lyrics: string
  attribution: string
  copyright: string
  updatedAt: string | null
}
const LYRICS_LOCAL = 'eccm.song-lyrics.v1'
const songKey = (title: string) => normalizeTitle(title)
export const lyricsLibrary = {
  async find(title: string): Promise<SavedLyrics[]> {
    if (!title.trim()) return []
    if (supabase) {
      const { data, error } = await supabase.from('song_lyrics').select('*').eq('song_key', songKey(title)).order('arrangement')
      if (!error)
        return data.map((r) => ({ title: r.title, arrangement: r.arrangement, lyrics: r.lyrics, attribution: r.attribution, copyright: r.copyright, updatedAt: r.updated_at }))
      if (!missingTable(error)) throw new Error(error.message)
    }
    try {
      const all: Record<string, SavedLyrics[]> = JSON.parse(localStorage.getItem(LYRICS_LOCAL) ?? '{}')
      return all[songKey(title)] ?? []
    } catch {
      return []
    }
  },
  /** Explicit "Save to lyrics library": never done automatically by editing a bulletin. */
  async save(l: SavedLyrics) {
    const row = { song_key: songKey(l.title), title: l.title, arrangement: l.arrangement, lyrics: l.lyrics, attribution: l.attribution, copyright: l.copyright, updated_by: readEditorName() }
    if (supabase) {
      const { error } = await supabase.from('song_lyrics').upsert(row, { onConflict: 'song_key,arrangement' })
      if (!error) return
      if (!missingTable(error)) throw new Error(error.message)
    }
    const all: Record<string, SavedLyrics[]> = JSON.parse(localStorage.getItem(LYRICS_LOCAL) ?? '{}')
    const list = (all[row.song_key] ?? []).filter((x) => x.arrangement !== l.arrangement)
    all[row.song_key] = [...list, { ...l, updatedAt: new Date().toISOString() }]
    localStorage.setItem(LYRICS_LOCAL, JSON.stringify(all))
  },
}
