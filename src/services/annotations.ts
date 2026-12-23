import { useSyncExternalStore } from 'react'
import type { Item } from '../utils/freehand'

/**
 * Study Area annotations, kept in memory for this tab only (never localStorage, sessionStorage,
 * IndexedDB, Supabase or any cloud service), so a reload or another device never sees them.
 * Each passage + translation has its own items and undo history. Once a passage has marks, its
 * text layout ("frame") is held fixed so marks stay on the words they were drawn on.
 */
export interface Frame { width: number; size: number; leading: number; verses: boolean; headings: boolean }
interface Page { items: Item[]; past: Item[][]; future: Item[][]; frame: Frame | null }

const pages = new Map<string, Page>()
const listeners = new Set<() => void>()
let version = 0
let unsaved = false
const emit = () => {
  version++
  listeners.forEach((fn) => fn())
}
const page = (key: string): Page => {
  let p = pages.get(key)
  if (!p) pages.set(key, (p = { items: [], past: [], future: [], frame: null }))
  return p
}

export const annotationKey = (reference: string, edition: string) => `${reference.trim().toLowerCase()}|${edition}`

/** One undoable step: a finished stroke, shape, text change, erase, move or recolor. */
export function commit(key: string, items: Item[], frame?: Frame) {
  const p = page(key)
  p.past = [...p.past.slice(-99), p.items]
  p.future = []
  p.items = items
  if (items.length && !p.frame && frame) p.frame = frame
  if (!items.length && !p.past.some((s) => s.length)) p.frame = null
  unsaved = true
  emit()
}
export function undo(key: string) {
  const p = page(key)
  const prev = p.past.pop()
  if (!prev) return
  p.future.push(p.items)
  p.items = prev
  emit()
}
export function redo(key: string) {
  const p = page(key)
  const next = p.future.pop()
  if (!next) return
  p.past.push(p.items)
  p.items = next
  emit()
}
/** Annotations were downloaded: leaving no longer loses work (until the next change). */
export function markAnnotationsExported() {
  unsaved = false
  emit()
}
export function clearAllAnnotations() {
  pages.clear()
  unsaved = false
  emit()
}
export const hasUnsavedAnnotations = () => unsaved && [...pages.values()].some((p) => p.items.length > 0)

const subscribe = (fn: () => void) => {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
const snapshot = () => version

export function annotationsFor(key: string) {
  const p = pages.get(key)
  return { items: p?.items ?? [], frame: p?.frame ?? null, canUndo: !!p?.past.length, canRedo: !!p?.future.length }
}
export function useAnnotations(key: string) {
  useSyncExternalStore(subscribe, snapshot)
  return annotationsFor(key)
}

window.addEventListener('beforeunload', (e) => {
  if (!hasUnsavedAnnotations()) return
  e.preventDefault()
  e.returnValue = ''
})
