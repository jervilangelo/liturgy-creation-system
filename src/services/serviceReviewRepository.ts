import { supabase } from '../lib/supabase'
import type { Database, Json } from '../types/database'
import type { ReviewSection, ReviewSummary, ServiceReview } from '../types/serviceReview'
import { resolvedValue } from '../utils/fieldValues'
import type { FieldValues } from '../types/liturgy'

type Row = Database['public']['Tables']['service_reviews']['Row']

/** Someone else saved this review (or created it first) since it was loaded here. */
export class ReviewConflictError extends Error {
  readonly current: ServiceReview | null
  constructor(current: ServiceReview | null) {
    super('This review was changed on another device.')
    this.current = current
  }
}

const sectionsOf = (json: Json): ReviewSection[] =>
  Array.isArray(json)
    ? (json as unknown as ReviewSection[])
        .filter((s) => s && typeof s === 'object' && typeof s.id === 'string')
        .map((s) => ({
          id: s.id,
          title: String(s.title ?? ''),
          items: Array.isArray(s.items) ? s.items.map((i) => ({ id: String(i.id), text: String(i.text ?? '') })) : [],
        }))
    : []

function fromRow(r: Row): ServiceReview {
  return {
    id: r.id,
    serviceDate: r.service_date,
    meetingDate: r.meeting_date ?? '',
    meetingTime: (r.meeting_time ?? '').slice(0, 5),
    attendees: Array.isArray(r.attendees) ? (r.attendees as unknown[]).map(String) : [],
    sections: sectionsOf(r.sections),
    status: r.status as ServiceReview['status'],
    version: r.version,
    updatedBy: r.updated_by,
    finalizedAt: r.finalized_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }
}

const columns = (r: ServiceReview, editor: string | null) => ({
  meeting_date: r.meetingDate || null,
  meeting_time: r.meetingTime || null,
  attendees: r.attendees.map((a) => a.trim()).filter(Boolean) as unknown as NonNullable<Json>,
  sections: r.sections as unknown as NonNullable<Json>,
  status: r.status,
  updated_by: editor,
})

const SUMMARY = 'service_date, meeting_date, attendees, sections, status, updated_at'
export const HISTORY_PAGE = 20

export interface HistoryFilter {
  keyword?: string
  attendee?: string
  /** YYYY-MM, or YYYY for a whole year. */
  period?: string
}

/** Escapes a term for a PostgREST ilike pattern. */
const like = (term: string) => `*${term.toLowerCase().replace(/[%*,()\\]/g, ' ').trim()}*`

export function serviceReviewRepository(client = supabase!) {
  const get = async (date: string): Promise<ServiceReview | null> => {
    const { data, error } = await client.from('service_reviews').select('*').eq('service_date', date).maybeSingle()
    if (error) throw new Error(error.message)
    return data ? fromRow(data) : null
  }

  return {
    get,

    /** The latest review before `date` (for reference while reviewing). */
    async previous(date: string): Promise<ServiceReview | null> {
      const { data, error } = await client
        .from('service_reviews')
        .select('*')
        .lt('service_date', date)
        .order('service_date', { ascending: false })
        .limit(1)
        .maybeSingle()
      if (error) throw new Error(error.message)
      return data ? fromRow(data) : null
    },

    /** Newest first, a page at a time, with keyword / attendee / month search. Adds each Sunday's preacher. */
    async history(filter: HistoryFilter, offset = 0): Promise<{ rows: ReviewSummary[]; more: boolean }> {
      let q = client.from('service_reviews').select(SUMMARY).order('service_date', { ascending: false })
      if (filter.keyword?.trim()) q = q.ilike('search_text', like(filter.keyword))
      if (filter.attendee?.trim()) q = q.ilike('attendees_text', like(filter.attendee))
      if (filter.period && /^\d{4}(-\d{2})?$/.test(filter.period)) {
        const [y, m] = filter.period.split('-').map(Number)
        const start = m ? `${y}-${String(m).padStart(2, '0')}-01` : `${y}-01-01`
        const end = m ? (m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`) : `${y + 1}-01-01`
        q = q.gte('service_date', start).lt('service_date', end)
      }
      const { data, error } = await q.range(offset, offset + HISTORY_PAGE)
      if (error) throw new Error(error.message)
      const page = data.slice(0, HISTORY_PAGE)
      const dates = page.map((r) => r.service_date)
      const preachers = new Map<string, string>()
      if (dates.length) {
        const { data: lit } = await client.from('liturgies').select('service_date, assignments').in('service_date', dates)
        for (const l of lit ?? []) {
          const p = resolvedValue('preacher', (l.assignments ?? {}) as FieldValues)
          if (p) preachers.set(l.service_date, p)
        }
      }
      return {
        rows: page.map((r) => ({
          serviceDate: r.service_date,
          meetingDate: r.meeting_date,
          attendees: Array.isArray(r.attendees) ? r.attendees.length : 0,
          sections: sectionsOf(r.sections).filter((s) => s.items.some((i) => i.text.trim())).length,
          status: r.status as ReviewSummary['status'],
          updatedAt: r.updated_at,
          preacher: preachers.get(r.service_date),
        })),
        more: data.length > HISTORY_PAGE,
      }
    },

    /**
     * Saves against the version this device loaded (0 for a new review). A duplicate date or
     * a newer save from another device raises ReviewConflictError instead of overwriting.
     */
    async save(review: ServiceReview, editor: string | null): Promise<ServiceReview> {
      if (review.version === 0) {
        const { data, error } = await client
          .from('service_reviews')
          .insert({ service_date: review.serviceDate, ...columns(review, editor) })
          .select('*')
          .single()
        if (error?.code === '23505') throw new ReviewConflictError(await get(review.serviceDate))
        if (error) throw new Error(error.message)
        return fromRow(data)
      }
      const { data, error } = await client
        .from('service_reviews')
        .update({ ...columns(review, editor), version: review.version + 1 })
        .eq('service_date', review.serviceDate)
        .eq('version', review.version)
        .select('*')
        .maybeSingle()
      if (error && error.code !== '40001') throw new Error(error.message)
      if (!data) throw new ReviewConflictError(await get(review.serviceDate))
      return fromRow(data)
    },
  }
}

export type ServiceReviewRepository = ReturnType<typeof serviceReviewRepository>
