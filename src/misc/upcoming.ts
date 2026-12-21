import { supabase } from '../lib/supabase'
import { liturgyRepository, type SavedLiturgy } from '../services/liturgyRepository'
import { todayIn } from '../utils/dateUtils'
import { TEMPLATES } from '../bulletin/templates'
import { suggestTemplate } from '../bulletin/templates'

export type LiturgyState = 'locked' | 'draft' | 'unsaved'

/** The service the public bulletin is for: the nearest Sunday from today (Manila) with liturgy work. */
export interface Upcoming {
  date: string
  state: LiturgyState
  liturgy: SavedLiturgy | null
  draft: { status: string; finalizedAt: string | null; finalizedBy: string | null; updatedAt: string } | null
  /** The bulletin for this Sunday: Ordinary, CPP or Communion. */
  bulletinType: string
  templateId: ReturnType<typeof suggestTemplate>
}

const hasContent = (data: unknown) => !!data && typeof data === 'object' && Object.values(data).some((v) => typeof v === 'string' && v.trim())

/**
 * The nearest upcoming Sunday that has a saved liturgy or a draft with content, by service date
 * (never by when a record was last edited). A draft nearer than a locked later Sunday is returned
 * as it is, never skipped.
 */
export async function findUpcoming(today = todayIn()): Promise<Upcoming | null> {
  if (!supabase) return null
  const [saved, drafts] = await Promise.all([
    supabase.from('liturgies').select('service_date').gte('service_date', today).order('service_date').limit(1),
    supabase.from('liturgy_drafts').select('service_date,draft_data').gte('service_date', today).order('service_date').limit(12),
  ])
  if (saved.error) throw new Error(saved.error.message)
  if (drafts.error) throw new Error(drafts.error.message)
  const dates = [saved.data[0]?.service_date, drafts.data.find((d) => hasContent(d.draft_data))?.service_date].filter((d): d is string => !!d).sort()
  const date = dates[0]
  if (!date) return null

  const [liturgy, draftRow] = await Promise.all([
    liturgyRepository.get(date),
    supabase.from('liturgy_drafts').select('status,finalized_at,finalized_by,updated_at,template_id').eq('service_date', date).maybeSingle(),
  ])
  if (draftRow.error) throw new Error(draftRow.error.message)
  const draft = draftRow.data
    ? { status: draftRow.data.status, finalizedAt: draftRow.data.finalized_at, finalizedBy: draftRow.data.finalized_by, updatedAt: draftRow.data.updated_at }
    : null
  // Saved and not reopened is locked; a saved liturgy reopened for revision is a draft again.
  const state: LiturgyState = !liturgy ? 'unsaved' : draft && draft.status !== 'finalized' ? 'draft' : 'locked'
  const templateId = suggestTemplate(liturgy?.templateId ?? draftRow.data?.template_id ?? 'regular')
  return { date, state, liturgy, draft, templateId, bulletinType: TEMPLATES.find((t) => t.id === templateId)!.name }
}

/** Changes in the liturgy that make a prepared or published bulletin out of date. */
export const liturgyStamp = (u: Upcoming | null) => (u ? `${u.date}|${u.liturgy?.version ?? 0}|${u.state}|${u.draft?.finalizedAt ?? ''}` : '')
