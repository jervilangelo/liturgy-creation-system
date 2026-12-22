import { useCallback, useEffect, useMemo, useState } from 'react'
import { useVolunteerLists } from '../services/volunteers'
import { supabase } from '../lib/supabase'
import type { FieldValues, TemplateId } from '../types/liturgy'
import type { Database } from '../types/database'
import { readEditorName } from '../collab/identity'
import { addDays } from '../utils/dateUtils'
import {
  ROLES,
  hasConflict,
  overlaps,
  recommend,
  recommendAll,
  rotationActive,
  type Declaration,
  type Role,
  type ServiceRecord,
} from '../utils/rotation'

type Row = Database['public']['Tables']['member_unavailability']['Row']
const toDeclaration = (r: Row): Declaration => ({
  id: r.id,
  member: r.member,
  start: r.start_date,
  end: r.end_date,
  reason: r.reason,
  declaredBy: r.declared_by,
  updatedAt: r.updated_at,
})
/** History reaches back a little over a year (current-year counts, last served) and ahead one window. */
const span = (date: string) => ({ from: addDays(date, -400), to: addDays(date, 84) })

export type Rotation = ReturnType<typeof useRotation>

/**
 * Finalized assignment history and declared unavailability for the selected Sunday, kept live
 * through Realtime, with the suggestions and conflicts they imply. Suggestions never change a
 * field; the planner applies them.
 */
export function useRotation(date: string, templateId: TemplateId, values: FieldValues) {
  const enabled = !!supabase && rotationActive(date)
  const [history, setHistory] = useState<ServiceRecord[] | null>(null)
  const [declarations, setDeclarations] = useState<Declaration[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  const loadDeclarations = useCallback(async () => {
    if (!supabase) return []
    const { data, error } = await supabase
      .from('member_unavailability')
      .select('*')
      .gte('end_date', addDays(date, -400))
      .order('start_date')
    if (error) throw error
    const next = data.map(toDeclaration)
    setDeclarations(next)
    return next
  }, [date])

  const loadHistory = useCallback(async () => {
    if (!supabase) return
    const { from, to } = span(date)
    const { data, error } = await supabase
      .from('liturgies')
      .select('service_date,template_id,assignments')
      .gte('service_date', from)
      .lte('service_date', to)
    if (error) throw error
    setHistory(
      data.map((r) => ({
        date: r.service_date,
        templateId: r.template_id as TemplateId,
        assignments: (r.assignments ?? {}) as Partial<Record<string, string>>,
      })),
    )
  }, [date])

  useEffect(() => {
    if (!supabase) return
    const client = supabase
    let live = true
    const first = window.setTimeout(() => {
      Promise.all([loadHistory(), loadDeclarations()]).then(
        () => live && setError(null),
        (e: Error) => live && setError(e.message || 'Could not load availability.'),
      )
    }, 0)
    // Another planner's declaration or finalized liturgy updates suggestions here at once.
    const channel = client
      .channel('rotation-' + date)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'member_unavailability' }, () => void loadDeclarations().catch(() => {}))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'liturgies' }, () => void loadHistory().catch(() => {}))
      .subscribe()
    return () => {
      live = false
      window.clearTimeout(first)
      void client.removeChannel(channel)
    }
  }, [date, attempt, loadHistory, loadDeclarations])

  const current = useMemo(
    () => ({ serviceLeader: values.serviceLeader?.trim() || undefined, scriptureReader: values.scriptureReader?.trim() || undefined }),
    [values.serviceLeader, values.scriptureReader],
  )
  const ready = !!history && !!declarations
  // The lists can change while the page is open (Admin Console): recompute when they do.
  const lists = useVolunteerLists()
  const suggestions = useMemo(
    () => (enabled && ready && lists ? recommendAll(date, templateId, history, declarations, current) : null),
    [enabled, ready, date, templateId, history, declarations, current, lists],
  )
  /** A chosen member declared unavailable, with the best replacement who is not them. */
  const conflicts = useMemo(() => {
    const out: Partial<Record<Role, ReturnType<typeof recommend>>> = {}
    if (!enabled || !ready || !lists) return out
    for (const role of ROLES) {
      if (!hasConflict(current[role], date, declarations)) continue
      const other = role === 'serviceLeader' ? current.scriptureReader : current.serviceLeader
      out[role] = recommend(role, date, templateId, history, declarations, other, current[role])
    }
    return out
  }, [enabled, ready, date, templateId, history, declarations, current, lists])

  /** Re-reads declarations just before finalizing; returns the roles whose choice is now unavailable. */
  const revalidate = useCallback(
    async (latest: FieldValues): Promise<Role[]> => {
      if (!enabled) return []
      const fresh = await loadDeclarations()
      return ROLES.filter((role) => hasConflict(latest[role]?.trim(), date, fresh))
    },
    [enabled, date, loadDeclarations],
  )

  /** Saves one declaration per entry, merging any that overlap or touch an existing one. */
  const declare = useCallback(
    async (member: string, ranges: { start: string; end: string }[], reason: string, editing?: string) => {
      if (!supabase) throw new Error('Availability is not available on this site.')
      const all = declarations ?? (await loadDeclarations())
      const declaredBy = readEditorName()
      for (const range of ranges) {
        const touching = overlaps(all, member, range.start, range.end, editing)
        const start = [range.start, ...touching.map((d) => d.start)].sort()[0]
        const end = [range.end, ...touching.map((d) => d.end)].sort().at(-1)!
        const fields = { member, start_date: start, end_date: end, reason: reason.trim() || null, declared_by: declaredBy }
        const target = editing ?? touching[0]?.id
        const { error } = target
          ? await supabase.from('member_unavailability').update(fields).eq('id', target)
          : await supabase.from('member_unavailability').insert(fields)
        if (error) throw error
        const extra = touching.filter((d) => d.id !== target).map((d) => d.id)
        if (extra.length) {
          const { error: removeError } = await supabase.from('member_unavailability').delete().in('id', extra)
          if (removeError) throw removeError
        }
      }
      await loadDeclarations()
    },
    [declarations, loadDeclarations],
  )

  const remove = useCallback(
    async (id: string) => {
      if (!supabase) return
      const { error } = await supabase.from('member_unavailability').delete().eq('id', id)
      if (error) throw error
      await loadDeclarations()
    },
    [loadDeclarations],
  )

  return {
    available: !!supabase,
    enabled,
    loading: enabled && !ready && !error,
    error,
    history: history ?? [],
    declarations: declarations ?? [],
    suggestions,
    conflicts,
    refresh: () => setAttempt((n) => n + 1),
    revalidate,
    declare,
    remove,
  }
}
