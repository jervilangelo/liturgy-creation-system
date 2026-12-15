import { useCallback, useState } from 'react'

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

export function useEditorName() {
  const [name, setNameState] = useState<string | null>(readEditorName)
  const setName = useCallback((n: string) => {
    const clean = n.trim().slice(0, 40)
    if (!clean) return
    try {
      localStorage.setItem(NAME_KEY, clean)
    } catch {
      /* the name still applies for this visit */
    }
    setNameState(clean)
  }, [])
  return { name, setName }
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
