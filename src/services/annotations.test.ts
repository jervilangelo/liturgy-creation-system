import { beforeAll, beforeEach, expect, it, vi } from 'vitest'
import type { Item } from '../utils/freehand'

let store: typeof import('./annotations')
const setItem = vi.fn()
beforeAll(async () => {
  // The store registers a leave warning; give it a window. Storage is watched to prove it is never used.
  vi.stubGlobal('window', { addEventListener: vi.fn() })
  vi.stubGlobal('localStorage', { setItem, getItem: vi.fn() })
  vi.stubGlobal('sessionStorage', { setItem, getItem: vi.fn() })
  store = await import('./annotations')
})
beforeEach(() => store.clearAllAnnotations())

const ink = (id: string): Item => ({ id, kind: 'ink', tool: 'pen', points: [[0, 0, 0.5], [10, 10, 0.5]], size: 4, opacity: 1, pressure: false, color: '#e5484d', dx: 0, dy: 0 })
const frame = { width: 680, size: 19, leading: 1.75, verses: true, headings: true }

it('keeps each passage and translation separate', () => {
  const esv = store.annotationKey('John 3', 'ESV')
  const niv = store.annotationKey('John 3', 'NIV')
  expect(esv).not.toBe(niv)
  expect(store.annotationKey(' john 3 ', 'ESV')).toBe(esv)
})

it('makes one undo step per finished stroke, and redo restores it', () => {
  const key = store.annotationKey('Hebrews 1', 'ESV')
  store.commit(key, [ink('a')], frame)
  store.commit(key, [ink('a'), ink('b')], frame)
  store.undo(key)
  expect(store.annotationsFor(key).items.map((i) => i.id)).toEqual(['a'])
  store.redo(key)
  expect(store.annotationsFor(key).items.map((i) => i.id)).toEqual(['a', 'b'])
  store.undo(key)
  store.undo(key)
  expect(store.annotationsFor(key).items).toEqual([])
  expect(store.annotationsFor(key).canUndo).toBe(false)
})

it('holds the layout fixed once a passage has marks', () => {
  const key = store.annotationKey('Hebrews 2', 'ESV')
  store.commit(key, [ink('a')], frame)
  store.commit(key, [ink('a'), ink('b')], { ...frame, width: 400, size: 30 })
  expect(store.annotationsFor(key).frame).toEqual(frame)
})

it('warns before leaving only while undownloaded annotations exist, and never writes to storage', () => {
  const key = store.annotationKey('Hebrews 3', 'ESV')
  expect(store.hasUnsavedAnnotations()).toBe(false)
  store.commit(key, [ink('a')], frame)
  expect(store.hasUnsavedAnnotations()).toBe(true)
  store.markAnnotationsExported()
  expect(store.hasUnsavedAnnotations()).toBe(false)
  store.commit(key, [], frame)
  expect(store.hasUnsavedAnnotations()).toBe(false)
  expect(setItem).not.toHaveBeenCalled()

})
