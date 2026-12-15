import { useSyncExternalStore } from 'react'

/**
 * Self-reported editor names. Everyone signs in with the shared account, so a name only
 * labels presence and edits; it is not an authenticated identity.
 */
export const EDITOR_NAMES = [
  'Pastor Kim',
  'Pastor Mark',
  'Pastor Roseman',
  'Jherwin',
  'Joshua',
  'Jervil',
  'Abbey',
  'Elbert',
  'Eder',
  'JP',
  'Angelo',
  'Errol',
] as const

const NAME_KEY = 'liturgy:editor-name'

export function readEditorName(): string | null {
  try {
    const n = localStorage.getItem(NAME_KEY)?.trim()
    return n ? n.slice(0, 40) : null
  } catch {
    return null
  }
}

// One shared value for the whole page, so every module sees a name change at once.
let currentName: string | null = readEditorName()
const listeners = new Set<() => void>()
const subscribe = (fn: () => void) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

function setEditorName(n: string) {
  const clean = n.trim().slice(0, 40)
  if (!clean) return
  try {
    localStorage.setItem(NAME_KEY, clean)
  } catch {
    /* the name still applies for this visit */
  }
  currentName = clean
  for (const fn of listeners) fn()
}

export function useEditorName() {
  const name = useSyncExternalStore(subscribe, () => currentName)
  return { name, setName: setEditorName }
}

/** One id per browser tab, so two tabs of the same person count as two sessions. */
export const sessionId: string = (() => {
  try {
    const existing = sessionStorage.getItem('liturgy:session-id')
    if (existing) return existing
    const id = crypto.randomUUID()
    sessionStorage.setItem('liturgy:session-id', id)
    return id
  } catch {
    return crypto.randomUUID()
  }
})()

/** "Pastor Kim" → "KI", "Jervil" → "JE", "Juan Dela Cruz" → "JD". */
export function initials(name: string): string {
  const words = name.replace(/^(Pastor|Bro\.|Deacon)\s+/i, '').trim().split(/\s+/).filter(Boolean)
  const letters = words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? '?').slice(0, 2)
  return letters.toUpperCase()
}
