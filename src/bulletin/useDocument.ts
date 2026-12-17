import { useCallback, useReducer } from 'react'
import type { BulletinDoc } from './model'

interface State {
  doc: BulletinDoc | null
  past: BulletinDoc[]
  future: BulletinDoc[]
  group: string | null
  at: number
}
type Action =
  | { type: 'reset'; doc: BulletinDoc | null }
  | { type: 'change'; next: BulletinDoc; group?: string }
  | { type: 'undo' }
  | { type: 'redo' }

const LIMIT = 200
/** Changes in the same group within this window (one drag, one burst of typing) undo together. */
const MERGE_MS = 900

function reducer(s: State, a: Action): State {
  switch (a.type) {
    case 'reset':
      return { doc: a.doc, past: [], future: [], group: null, at: 0 }
    case 'change': {
      if (!s.doc || a.next === s.doc) return s
      const now = performance.now()
      const merge = !!a.group && a.group === s.group && now - s.at < MERGE_MS
      return { doc: a.next, past: merge ? s.past : [...s.past.slice(-LIMIT), s.doc], future: [], group: a.group ?? null, at: now }
    }
    case 'undo':
      return s.past.length && s.doc ? { doc: s.past.at(-1)!, past: s.past.slice(0, -1), future: [s.doc, ...s.future], group: null, at: 0 } : s
    case 'redo':
      return s.future.length && s.doc ? { doc: s.future[0], past: [...s.past, s.doc], future: s.future.slice(1), group: null, at: 0 } : s
  }
}

/** The document with Undo and Redo. Every change, including page and template operations, is undoable. */
export function useDocument() {
  const [s, dispatch] = useReducer(reducer, { doc: null, past: [], future: [], group: null, at: 0 })
  return {
    doc: s.doc,
    canUndo: s.past.length > 0,
    canRedo: s.future.length > 0,
    reset: useCallback((doc: BulletinDoc | null) => dispatch({ type: 'reset', doc }), []),
    change: useCallback((next: BulletinDoc, group?: string) => dispatch({ type: 'change', next, group }), []),
    undo: useCallback(() => dispatch({ type: 'undo' }), []),
    redo: useCallback(() => dispatch({ type: 'redo' }), []),
  }
}
