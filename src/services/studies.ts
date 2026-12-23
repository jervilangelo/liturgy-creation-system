import { useSyncExternalStore } from 'react'

import { referenceKey } from '../../shared/editions'

/**
 * Study Area sessions: personal notes (annotations live in services/annotations). They are temporary
 * and private to this browser tab: kept in memory only (never in localStorage, sessionStorage,
 * IndexedDB, Supabase or any cloud storage), so a reload, a new tab or another device starts clean,
 * even on the shared account. The PDF export is how a study is kept.
 *
 * Earlier versions kept studies in this browser's IndexedDB database "eccm-personal-studies". It
 * is no longer read or written; it is left in place (not deleted automatically).
 */
export interface Study {
  id: string
  title: string
  reference: string
  notes: string
  created: number
  updated: number
  size: number
  width: number
}

type Library = {
  items: Study[]
  current: string
  status: 'Temporary'
  /** True when there are annotations or notes changed since the last export. */
  unsaved: boolean
}

let library: Library = { items: [], current: '', status: 'Temporary', unsaved: false }
const listeners = new Set<() => void>()
const subscribe = (fn: () => void) => {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
const hasWork = (s: Study) => !!s.notes.trim()
function publish(change: Partial<Library>, work = false) {
  library = { ...library, ...change }
  if (work) library = { ...library, unsaved: library.items.some(hasWork) }
  listeners.forEach((fn) => fn())
}

/** Kept for callers from the stored version; nothing is written anywhere now. */
export function flush() {}
export function loadStudies() {}

export function editStudy(id: string, patch: Partial<Pick<Study, 'notes' | 'title' | 'size' | 'width'>>) {
  const item = library.items.find((s) => s.id === id)
  if (!item) return
  const work = 'notes' in patch
  publish({ items: [{ ...item, ...patch, updated: Date.now() }, ...library.items.filter((s) => s !== item)] }, work)
}
export function createStudy(reference: string, source?: Study) {
  const now = Date.now()
  const id = crypto.randomUUID()
  const current = library.items.find((s) => s.id === library.current)
  const study: Study = {
    notes: '', size: current?.size ?? 19, width: current?.width ?? 700, ...source,
    reference, id, title: source ? source.title + ' (copy)' : reference, updated: now, created: now,
  }
  publish({ items: [study, ...library.items], current: id }, !!source)
  return study
}
export function visitReference(reference: string) {
  const current = library.items.find((s) => s.id === library.current)
  if (current && referenceKey(current.reference) === referenceKey(reference)) return
  const existing = library.items.find((s) => referenceKey(s.reference) === referenceKey(reference))
  if (existing) openStudy(existing.id)
  else createStudy(reference)
}
export function openStudy(id: string) {
  publish({ current: id })
}
export function deleteStudy(id: string) {
  const items = library.items.filter((s) => s.id !== id)
  publish({ items, current: id === library.current ? items[0]?.id ?? '' : library.current }, true)
}
/** The study was exported (printed or saved as PDF): leaving no longer loses work. */
export function markExported() {
  publish({ unsaved: false })
}
/** Clears every temporary study (signing out on a shared device). */
export function clearStudies() {
  publish({ items: [], current: '', unsaved: false })
}
export const hasUnsavedStudies = () => library.unsaved

export function useStudies() {
  return useSyncExternalStore(subscribe, () => library)
}

// Reloading or closing the tab discards temporary work: let the browser ask first, only when
// there is something to lose. The browser shows its own wording.
window.addEventListener('beforeunload', (e) => {
  if (!library.unsaved) return
  e.preventDefault()
  e.returnValue = ''
})
