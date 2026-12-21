import type { Change, Link, MenuItem, Schedule, Tracker } from '../../shared/kids'
import { getAccessToken } from '../services/auth'

/** Talks to /api/kids. The browser describes a change; the server reads the sheet and writes it. */

export interface KidsData {
  schedule: Schedule
  tracker: Tracker
  menu: MenuItem[]
  spreadsheetUrl: string
  sheets: Record<string, number>
  writable: boolean
  readOnly: string | null
  today: string
  fetchedAt: string
}

export interface Preview {
  changes: Change[]
  blocked: { date: string; label: string }[]
  created: string[]
  review: string[]
  hash: string
  writes: number
}

export type FieldConflict = { field: string; yours: unknown; sheet: unknown }

export class KidsApiError extends Error {
  readonly status: number
  readonly code?: string
  readonly fields?: FieldConflict[]
  readonly preview?: Preview
  constructor(message: string, status: number, body: { code?: string; fields?: FieldConflict[]; preview?: Preview } = {}) {
    super(message)
    this.status = status
    this.code = body.code
    this.fields = body.fields
    this.preview = body.preview
  }
}

export type OpInput =
  | { kind: 'edit'; id: string; expect: Record<string, unknown>; set: Record<string, unknown>; assign?: 'date' | 'lesson' }
  | { kind: 'cancel'; id: string; reason: string; label?: string; reschedule: boolean; assign: 'date' | 'lesson' }
  | { kind: 'add'; date: string; label: string }
  | { kind: 'restore'; historyId: string }

async function call<T>(init: RequestInit = {}, timeout = 45_000): Promise<T> {
  const token = await getAccessToken()
  const res = await fetch('/api/kids', {
    ...init,
    cache: 'no-store',
    headers: { ...(init.body && { 'content-type': 'application/json' }), ...(token && { authorization: `Bearer ${token}` }) },
    signal: AbortSignal.timeout(timeout),
  }).catch(() => {
    throw new KidsApiError('The connection dropped. Check it and retry.', 0)
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new KidsApiError(body.error ?? `The server responded ${res.status}.`, res.status, body)
  return body as T
}

let inflight: Promise<KidsData> | null = null
/** Concurrent refreshes share one request. */
export function loadKids(): Promise<KidsData> {
  inflight ??= call<KidsData>().finally(() => (inflight = null))
  return inflight
}

export const previewOp = (op: OpInput) => call<{ preview: Preview; writable: boolean; readOnly: string | null }>({ method: 'POST', body: JSON.stringify({ action: 'preview', op }) })

export const applyOp = (op: OpInput, hash: string, id: string) =>
  call<KidsData & { verified: true; summary: string }>({ method: 'POST', body: JSON.stringify({ action: 'apply', op, hash, id }) }, 60_000)

export const saveTask = (lesson: number, row: number, expect: { person: string; status: string }, set: { person?: string; status?: string }) =>
  call<{ verified: true; tracker: Tracker }>({ method: 'POST', body: JSON.stringify({ action: 'tracker', lesson, row, expect, set }) })

export const sameLinks = (a: Link[], b: Link[]) => JSON.stringify(a.map((l) => [l.label.trim(), l.url.trim()])) === JSON.stringify(b.map((l) => [l.label.trim(), l.url.trim()]))
