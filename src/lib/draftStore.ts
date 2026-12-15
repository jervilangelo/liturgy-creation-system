import { TEMPLATES } from '../config/templates'
import type { FieldId, FieldValues, LiturgyDraft, TemplateId } from '../types/liturgy'
import { parseIsoDate } from '../utils/dateUtils'

/**
 * Where drafts live. The prototype keeps one draft in LocalStorage; a Supabase-backed
 * store can implement the same interface later without touching the UI.
 */
export interface DraftStore {
  load(): LiturgyDraft | null
  save(draft: LiturgyDraft): void
}

const STORAGE_KEY = 'liturgy:draft:v1'

function sanitize(raw: unknown): LiturgyDraft | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (typeof r.date !== 'string' || !parseIsoDate(r.date)) return null
  if (typeof r.templateId !== 'string' || !(r.templateId in TEMPLATES)) return null
  const values: FieldValues = {}
  if (r.values && typeof r.values === 'object') {
    for (const [key, value] of Object.entries(r.values as Record<string, unknown>)) {
      if (typeof value === 'string') values[key as FieldId] = value
    }
  }
  return {
    date: r.date,
    templateId: r.templateId as TemplateId,
    templateOverridden: r.templateOverridden === true,
    values,
  }
}

export const localDraftStore: DraftStore = {
  load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      return raw ? sanitize(JSON.parse(raw)) : null
    } catch {
      return null
    }
  },
  save(draft) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(draft))
    } catch {
      // Storage full or blocked (private mode): the form still works, it just won't persist.
    }
  },
}
