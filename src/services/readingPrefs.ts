import { useSyncExternalStore } from 'react'

/** Reading preferences: how Scripture looks. Remembered on this device only (never study content). */
export interface Prefs {
  size: number
  leading: number
  width: 'narrow' | 'medium' | 'wide'
  verses: boolean
  headings: boolean
}
const KEY = 'study-reading'
const DEFAULT: Prefs = { size: 19, leading: 1.75, width: 'medium', verses: true, headings: true }
export const WIDTHS: Record<Prefs['width'], number> = { narrow: 560, medium: 680, wide: 820 }

function read(): Prefs {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (p && typeof p === 'object') {
      return {
        size: p.size >= 15 && p.size <= 28 ? p.size : DEFAULT.size,
        leading: p.leading >= 1.4 && p.leading <= 2.2 ? p.leading : DEFAULT.leading,
        width: p.width in WIDTHS ? p.width : DEFAULT.width,
        verses: p.verses !== false,
        headings: p.headings !== false,
      }
    }
  } catch {
    /* defaults */
  }
  return DEFAULT
}
let prefs = read()
const listeners = new Set<() => void>()
export function setPrefs(change: Partial<Prefs>) {
  prefs = { ...prefs, ...change }
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs))
  } catch {
    /* this visit only */
  }
  listeners.forEach((fn) => fn())
}
export const usePrefs = () => useSyncExternalStore((fn) => (listeners.add(fn), () => listeners.delete(fn)), () => prefs)
