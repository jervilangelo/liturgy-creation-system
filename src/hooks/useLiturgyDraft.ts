import { useCallback, useEffect, useState } from 'react'
import { localDraftStore, type DraftStore } from '../lib/draftStore'
import type { FieldId, LiturgyDraft, TemplateId } from '../types/liturgy'
import { detectTemplate, upcomingSunday } from '../utils/dateUtils'

function freshDraft(): LiturgyDraft {
  const date = upcomingSunday()
  return { date, templateId: detectTemplate(date), templateOverridden: false, values: {} }
}

/**
 * The one piece of form state. Values are keyed by field id, not by template, so
 * shared songs, passages and people carry across templates, and template-only values
 * (creed, communion assignments, scripture reading) wait for their template to return.
 */
export function useLiturgyDraft(store: DraftStore = localDraftStore) {
  const [draft, setDraft] = useState<LiturgyDraft>(() => store.load() ?? freshDraft())

  useEffect(() => {
    store.save(draft)
  }, [draft, store])

  const setDate = useCallback((date: string) => {
    // A new date re-detects the template and drops any manual override.
    setDraft((d) => ({ ...d, date, templateId: detectTemplate(date), templateOverridden: false }))
  }, [])

  const setTemplate = useCallback((templateId: TemplateId) => {
    setDraft((d) => ({ ...d, templateId, templateOverridden: templateId !== detectTemplate(d.date) }))
  }, [])

  const setValue = useCallback((id: FieldId, value: string) => {
    setDraft((d) => ({ ...d, values: { ...d.values, [id]: value } }))
  }, [])

  const clearValue = useCallback((id: FieldId) => {
    setDraft((d) => {
      const values = { ...d.values }
      delete values[id]
      return { ...d, values }
    })
  }, [])

  /** Clears every value; keeps the date and template. */
  const clearAll = useCallback(() => {
    setDraft((d) => ({ ...d, values: {} }))
  }, [])

  /** Replaces the form with a saved liturgy (e.g. the version saved on another device). */
  const loadSaved = useCallback((saved: { date: string; templateId: TemplateId; values: LiturgyDraft['values'] }) => {
    setDraft({
      date: saved.date,
      templateId: saved.templateId,
      templateOverridden: saved.templateId !== detectTemplate(saved.date),
      values: saved.values,
    })
  }, [])

  return { draft, setDate, setTemplate, setValue, clearValue, clearAll, loadSaved }
}
