import { useState } from 'react'
import type { Module } from '../lib/router'

export type ModuleState = 'loading' | 'ready' | 'failed'

/** What each module is waiting for while it opens. */
export const MODULE_COPY: Record<Module, { title: string; detail: string }> = {
  planning: { title: 'Preparing your workspace…', detail: 'Loading liturgy templates and song library.' },
  worship: { title: 'Preparing your worship workspace…', detail: 'Retrieving songs and chord information.' },
  suggestions: { title: 'Preparing song suggestions…', detail: 'Retrieving proposed songs and upcoming CPP selections.' },
  misc: { title: 'Preparing your workspace…', detail: 'Retrieving the upcoming liturgy and publishing status.' },
  bulletin: { title: 'Preparing your document…', detail: 'Loading templates, fonts, and service information.' },
  review: { title: 'Preparing your workspace…', detail: 'Retrieving service records and meeting minutes.' },
  study: { title: 'Preparing your study workspace…', detail: 'Restoring your Scripture, notes, and preferences.' },
  kids: { title: 'Preparing your ministry workspace…', detail: 'Loading schedules, teaching resources, and budget information.' },
  resources: { title: 'Preparing your resources…', detail: 'Retrieving ministry documents, meeting rooms, and shared links.' },
}

/**
 * Holds a module's content back until it is first ready, then keeps it shown: later reloads
 * inside the module use its own inline feedback. `attr` goes on the workspace as data-module.
 */
export function useModuleEntry(state: ModuleState) {
  const [readyAtOnce] = useState(state === 'ready')
  const [entered, setEntered] = useState(readyAtOnce)
  if (state === 'ready' && !entered) setEntered(true)
  return {
    state: entered ? ('ready' as const) : state,
    attr: entered ? (readyAtOnce ? undefined : 'revealed') : 'preparing',
  }
}
