import { supabase } from '../lib/supabase'
import type { Database, Json } from '../types/database'
import type { FieldValues, TemplateId } from '../types/liturgy'
import { resolvedValue } from '../utils/fieldValues'

export type SyncStatus = 'pending' | 'synced' | 'attention'

/** A finalized liturgy. One per service date. */
export interface SavedLiturgy {
  /** The service date (YYYY-MM-DD); the database also enforces one liturgy per date. */
  id: string
  date: string
  templateId: TemplateId
  /** Field id → raw SongList title (the identifier used to match sheet rows). */
  songs: FieldValues
  passages: FieldValues
  assignments: FieldValues
  /** Songs whose Last Sung this liturgy sets, as titled in the SongList (includes the Communion song). */
  sheetSongs: string[]
  /** The formatted liturgy exactly as copied. */
  text: string
  createdAt: string
  updatedAt: string
  /** Increases by one on every saved change; used to detect edits from another device. */
  version: number
  sync: {
    status: SyncStatus
    attemptedAt?: string
    syncedAt?: string
    message?: string
    /** Songs Google Sheets has confirmed for this date. */
    confirmedSongs: string[]
    notFound?: string[]
    ambiguous?: string[]
  }
  /** Songs removed after their Last Sung was already written; their dates may need a manual fix. */
  reconciliation: string[]
}

/** Another device saved this date since it was loaded here. */
export class LiturgyConflictError extends Error {
  readonly current: SavedLiturgy | null
  constructor(current: SavedLiturgy | null) {
    super('This liturgy was changed on another device.')
    this.current = current
  }
}

export interface LiturgyRepository {
  get(date: string): Promise<SavedLiturgy | null>
  /**
   * Saves the liturgy's content. `expectedVersion` is the version this edit started from
   * (null for a new date); a mismatch throws LiturgyConflictError instead of overwriting.
   */
  save(record: SavedLiturgy, expectedVersion: number | null): Promise<SavedLiturgy>
  /** Records the Google Sheets sync outcome without touching the content or version. */
  updateSync(record: SavedLiturgy): Promise<SavedLiturgy>
}

/* ---------------- LocalStorage (GitHub Pages prototype) ---------------- */

const KEY = 'liturgy:saved:v1'

function readAll(): Record<string, SavedLiturgy> {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}
function writeOne(record: SavedLiturgy) {
  const all = readAll()
  all[record.id] = record
  localStorage.setItem(KEY, JSON.stringify(all)) // throws if storage is unavailable: the save then fails visibly
}

export const localLiturgyRepository: LiturgyRepository = {
  async get(date) {
    const r = readAll()[date]
    return r ? { ...r, version: r.version ?? 1 } : null
  },
  async save(record, expectedVersion) {
    const current = await this.get(record.date)
    if ((current?.version ?? null) !== expectedVersion) throw new LiturgyConflictError(current)
    const next = { ...record, version: (expectedVersion ?? 0) + 1 }
    writeOne(next)
    return next
  },
  async updateSync(record) {
    writeOne(record)
    return record
  },
}

/* ---------------- Supabase (production) ---------------- */

type Row = Database['public']['Tables']['liturgies']['Row']
const asValues = (json: Json): FieldValues => (json && typeof json === 'object' && !Array.isArray(json) ? (json as FieldValues) : {})

function fromRow(row: Row): SavedLiturgy {
  return {
    id: row.service_date,
    date: row.service_date,
    templateId: row.template_id as TemplateId,
    songs: asValues(row.songs),
    passages: asValues(row.passages),
    assignments: asValues(row.assignments),
    sheetSongs: row.sheet_songs,
    text: row.liturgy_text,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    version: row.version,
    sync: {
      status: row.sync_status as SyncStatus,
      attemptedAt: row.sync_attempted_at ?? undefined,
      syncedAt: row.last_synced_at ?? undefined,
      message: row.sync_error ?? undefined,
      confirmedSongs: row.sync_confirmed_songs,
      notFound: row.sync_not_found,
      ambiguous: row.sync_ambiguous,
    },
    reconciliation: row.reconciliation,
  }
}

const syncColumns = (r: SavedLiturgy) => ({
  sync_status: r.sync.status,
  sync_attempted_at: r.sync.attemptedAt ?? null,
  last_synced_at: r.sync.syncedAt ?? null,
  sync_error: r.sync.status === 'pending' ? (r.sync.message ?? null) : null,
  sync_confirmed_songs: r.sync.confirmedSongs,
  sync_not_found: r.sync.notFound ?? [],
  sync_ambiguous: r.sync.ambiguous ?? [],
})

const contentColumns = (r: SavedLiturgy) => ({
  template_id: r.templateId,
  songs: r.songs as NonNullable<Json>,
  sheet_songs: r.sheetSongs,
  passages: r.passages as NonNullable<Json>,
  assignments: r.assignments as NonNullable<Json>,
  preacher: resolvedValue('preacher', r.assignments) || null,
  exhortation: r.assignments.exhortation ?? null,
  cpp_song_1: r.songs.cppSong1 ?? null,
  cpp_song_2: r.songs.cppSong2 ?? null,
  liturgy_text: r.text,
  reconciliation: r.reconciliation,
  ...syncColumns(r),
})

export function supabaseLiturgyRepository(client: NonNullable<typeof supabase>): LiturgyRepository {
  const get = async (date: string) => {
    const { data, error } = await client.from('liturgies').select('*').eq('service_date', date).maybeSingle()
    if (error) throw new Error(error.message)
    return data ? fromRow(data) : null
  }
  return {
    get,
    async save(record, expectedVersion) {
      if (expectedVersion === null) {
        const { data, error } = await client
          .from('liturgies')
          .insert({ service_date: record.date, ...contentColumns(record) })
          .select('*')
          .single()
        if (error?.code === '23505') throw new LiturgyConflictError(await get(record.date)) // saved elsewhere meanwhile
        if (error) throw new Error(error.message)
        return fromRow(data)
      }
      const { data, error } = await client
        .from('liturgies')
        .update({ ...contentColumns(record), version: expectedVersion + 1 })
        .eq('service_date', record.date)
        .eq('version', expectedVersion)
        .select('*')
        .maybeSingle()
      if (error && error.code !== '40001') throw new Error(error.message)
      if (!data) throw new LiturgyConflictError(await get(record.date))
      return fromRow(data)
    },
    async updateSync(record) {
      const { data, error } = await client
        .from('liturgies')
        .update(syncColumns(record))
        .eq('service_date', record.date)
        .select('*')
        .single()
      if (error) throw new Error(error.message)
      return fromRow(data)
    },
  }
}

export const liturgyRepository: LiturgyRepository = supabase
  ? supabaseLiturgyRepository(supabase)
  : localLiturgyRepository
