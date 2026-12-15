import type { FieldValues, TemplateId } from '../types/liturgy'

export type SyncStatus = 'pending' | 'synced' | 'attention'

/** A finalized liturgy. One per service date. */
export interface SavedLiturgy {
  /** The service date (YYYY-MM-DD) doubles as the id, so a date can't be saved twice. */
  id: string
  date: string
  templateId: TemplateId
  songs: FieldValues
  passages: FieldValues
  assignments: FieldValues
  /** Songs whose Last Sung this liturgy sets, as titled in the SongList (includes the Communion song). */
  sheetSongs: string[]
  /** The formatted liturgy exactly as copied. */
  text: string
  createdAt: string
  updatedAt: string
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

/**
 * Storage for finalized liturgies. Async so a Supabase implementation can replace the
 * LocalStorage one without touching the app.
 */
export interface LiturgyRepository {
  list(): Promise<SavedLiturgy[]>
  get(date: string): Promise<SavedLiturgy | null>
  put(record: SavedLiturgy): Promise<SavedLiturgy>
}

const KEY = 'liturgy:saved:v1'

function readAll(): Record<string, SavedLiturgy> {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

export const localLiturgyRepository: LiturgyRepository = {
  async list() {
    return Object.values(readAll()).sort((a, b) => b.date.localeCompare(a.date))
  },
  async get(date) {
    return readAll()[date] ?? null
  },
  async put(record) {
    const all = readAll()
    all[record.id] = record
    localStorage.setItem(KEY, JSON.stringify(all)) // throws if storage is unavailable: the save then fails visibly
    return record
  },
}
