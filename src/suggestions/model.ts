import { CPP_SLOTS, eligibleQueue, recommend, titleKey, type CppSlot, type DisplayStatus, type Suggestion } from '../../shared/songSuggestions'
import type { CppService, Registration } from '../services/songSuggestions'

/**
 * What Song Suggestion shows, worked out from the records (pure, so every planner sees the same):
 * which CPP date is being planned, what to recommend for its empty slots, and each suggestion's
 * status. Selections come only from the liturgies; recommendations are never saved.
 */
export interface Board {
  /** The next few CPP dates, nearest first. */
  services: CppService[]
  /** Finalized CPP liturgies (saved records), newest first. */
  history: CppService[]
  registrations: Registration[]
  suggestions: Suggestion[]
  songTitles: readonly string[]
}

const filled = (s: CppService) => CPP_SLOTS.map((slot) => s.songs[slot]).filter(Boolean)

/** Every title a liturgy already holds: upcoming drafts, finalized services and history. */
export function takenKeys(board: Pick<Board, 'services' | 'history'>): Set<string> {
  return new Set([...board.services, ...board.history].filter((s) => s.templateId === 'cpp').flatMap(filled).map(titleKey))
}

/** The CPP date being planned: the first upcoming second Sunday that uses the CPP template and isn't finalized. */
export function planningTarget(services: readonly CppService[]): CppService | null {
  return services.find((s) => s.templateId === 'cpp' && !s.finalized) ?? null
}

export function recommendations(board: Board): { target: CppService | null; picks: Partial<Record<CppSlot, Suggestion>>; queue: Suggestion[] } {
  const target = planningTarget(board.services)
  const queue = eligibleQueue(board.suggestions, takenKeys(board))
  return { target, queue, picks: target ? recommend(queue, target.songs) : {} }
}

export function isListed(title: string, songTitles: readonly string[]): boolean {
  const key = titleKey(title)
  return songTitles.some((t) => titleKey(t) === key)
}

/** A suggestion's status as shown: closing statuses first, then what the liturgies say. */
export function displayStatus(s: Suggestion, board: Board, picks: Partial<Record<CppSlot, Suggestion>>): DisplayStatus {
  if (s.status === 'Withdrawn' || s.status === 'Deferred' || s.status === 'Introduced') return s.status
  const key = titleKey(s.title)
  const services = [...board.services, ...board.history].filter((x) => x.templateId === 'cpp')
  if (s.status === 'Finalized' || s.schedule || services.some((x) => x.finalized && filled(x).some((t) => titleKey(t) === key))) return 'Finalized'
  if (services.some((x) => !x.finalized && filled(x).some((t) => titleKey(t) === key))) return 'Scheduled'
  if (Object.values(picks).some((p) => p && titleKey(p.title) === key)) return 'Suggested'
  return 'Pending'
}

export function slotKind(service: CppService, slot: CppSlot): 'new' | 'reintroduced' {
  return service.modes[slot] === 'new' ? 'new' : 'reintroduced'
}

export function summary(board: Board, statuses: Map<Suggestion, DisplayStatus>) {
  const count = (...wanted: DisplayStatus[]) => [...statuses.values()].filter((s) => wanted.includes(s)).length
  const finalizedSlots = board.history.flatMap((h) => CPP_SLOTS.filter((slot) => h.songs[slot]).map((slot) => slotKind(h, slot)))
  return {
    pending: count('Pending', 'Suggested'),
    scheduled: count('Scheduled'),
    finalizedNew: finalizedSlots.filter((k) => k === 'new').length,
    introduced: count('Introduced'),
    reintroduced: finalizedSlots.filter((k) => k === 'reintroduced').length,
    next: board.services.find((s) => s.templateId === 'cpp')?.date ?? null,
  }
}

export interface HistoryEntry {
  key: string
  /** A service date (finalized liturgy) or a month (YYYY-MM, from the sheet's Schedule column). */
  date: string
  source: 'liturgy' | 'sheet'
  songs: { slot: CppSlot | null; title: string; kind: 'new' | 'reintroduced' | null; suggestion: Suggestion | null; registration: Registration | null }[]
}

/**
 * Introduction history: finalized CPP liturgies, plus the months recorded in the Proposed New Songs
 * sheet before liturgies were saved here (shown as the sheet has them, never filled in).
 */
export function history(board: Board): HistoryEntry[] {
  const find = (title: string) => board.suggestions.find((s) => titleKey(s.title) === titleKey(title)) ?? null
  const entries: HistoryEntry[] = board.history.map((h) => ({
    key: h.date,
    date: h.date,
    source: 'liturgy',
    songs: CPP_SLOTS.filter((slot) => h.songs[slot]).map((slot) => ({
      slot,
      title: h.songs[slot],
      kind: slotKind(h, slot),
      suggestion: find(h.songs[slot]),
      registration: board.registrations.find((r) => r.date === h.date && r.slot === slot) ?? null,
    })),
  }))
  const covered = new Set(board.history.map((h) => h.date.slice(0, 7)))
  const months = new Map<string, Suggestion[]>()
  for (const s of board.suggestions) if (s.schedule && !covered.has(s.schedule)) months.set(s.schedule, [...(months.get(s.schedule) ?? []), s])
  for (const [month, list] of months) entries.push({ key: 'm' + month, date: month, source: 'sheet', songs: list.map((s) => ({ slot: null, title: s.title, kind: null, suggestion: s, registration: null })) })
  return entries.sort((a, b) => b.date.localeCompare(a.date))
}
