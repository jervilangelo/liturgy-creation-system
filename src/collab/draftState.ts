import type { FieldValues, TemplateId } from '../types/liturgy'

/**
 * Pure state rules for the shared draft. The database assigns every change a revision;
 * a client only ever moves a field forward, never back, and never lets a remote change
 * silently replace something the user typed but has not yet saved (that becomes a conflict).
 */

/** The template is revisioned like a field under this key. */
export const TEMPLATE_KEY = '__template'

export interface ServerDraft {
  service_date: string
  template_id: string
  template_overridden: boolean
  draft_data: Record<string, unknown>
  field_versions: Record<string, unknown>
  field_editors: Record<string, unknown>
  version: number
  status: 'draft' | 'finalized'
  finalized_by: string | null
  finalized_at: string | null
}

export interface Conflict {
  /** The value now saved in the shared draft. */
  theirs: string
  rev: number
  editor?: string
}

export interface SharedState {
  date: string
  templateId: TemplateId
  templateOverridden: boolean
  /** What the form shows: server values with this user's unsaved edits on top. */
  values: FieldValues
  /** Last known server revision per field. */
  revs: Record<string, number>
  /** Local edits not yet confirmed by the server, with the revision they were based on. */
  pending: Record<string, { value: string; baseRev: number }>
  conflicts: Record<string, Conflict>
  version: number
  status: 'draft' | 'finalized'
  finalizedBy: string | null
  finalizedAt: string | null
}

const str = (v: unknown) => (typeof v === 'string' ? v : '')
const num = (v: unknown) => (typeof v === 'number' ? v : Number(v) || 0)

export function fromServer(row: ServerDraft): SharedState {
  const values: FieldValues = {}
  for (const [k, v] of Object.entries(row.draft_data ?? {})) if (str(v)) (values as Record<string, string>)[k] = str(v)
  const revs: Record<string, number> = {}
  for (const [k, v] of Object.entries(row.field_versions ?? {})) revs[k] = num(v)
  return {
    date: row.service_date,
    templateId: row.template_id as TemplateId,
    templateOverridden: row.template_overridden,
    values,
    revs,
    pending: {},
    conflicts: {},
    version: num(row.version),
    status: row.status,
    finalizedBy: row.finalized_by,
    finalizedAt: row.finalized_at,
  }
}

const setValue = (values: FieldValues, field: string, value: string): FieldValues => {
  const next = { ...values } as Record<string, string>
  if (value) next[field] = value
  else delete next[field]
  return next as FieldValues
}

/** The user changed a field. It stays pending until the server confirms it. */
export function localEdit(s: SharedState, field: string, value: string): SharedState {
  const baseRev = s.pending[field]?.baseRev ?? s.revs[field] ?? 0
  return { ...s, values: setValue(s.values, field, value), pending: { ...s.pending, [field]: { value, baseRev } } }
}

/** The server stored `sent` for `field` at `rev`. Newer local typing stays pending on top. */
export function acknowledged(s: SharedState, field: string, sent: string, rev: number): SharedState {
  const pending = { ...s.pending }
  if (pending[field]?.value === sent) delete pending[field]
  else if (pending[field]) pending[field] = { ...pending[field], baseRev: rev }
  const conflicts = { ...s.conflicts }
  delete conflicts[field]
  return { ...s, revs: { ...s.revs, [field]: Math.max(rev, s.revs[field] ?? 0) }, pending, conflicts, version: Math.max(s.version, rev) }
}

/** The server refused a stale write: show what is saved now and let the user choose. */
export function rejected(s: SharedState, field: string, theirs: string, rev: number, editor?: string): SharedState {
  if (s.pending[field] && s.pending[field].value === theirs) return acknowledged(s, field, theirs, rev)
  return { ...s, revs: { ...s.revs, [field]: rev }, conflicts: { ...s.conflicts, [field]: { theirs, rev, editor } } }
}

/** Someone else changed a field. Old or duplicate events are ignored. */
export function remoteField(s: SharedState, field: string, value: string, rev: number, editor?: string): SharedState {
  if (rev <= (s.revs[field] ?? 0)) return s
  const mine = s.pending[field]
  if (mine) {
    if (mine.value === value) return acknowledged(s, field, value, rev)
    return { ...s, revs: { ...s.revs, [field]: rev }, conflicts: { ...s.conflicts, [field]: { theirs: value, rev, editor } }, version: Math.max(s.version, rev) }
  }
  return { ...s, values: setValue(s.values, field, value), revs: { ...s.revs, [field]: rev }, version: Math.max(s.version, rev) }
}

/** Keep my value: it will be sent again on top of their revision. */
export function keepMine(s: SharedState, field: string): SharedState {
  const c = s.conflicts[field]
  if (!c || !s.pending[field]) return s
  const conflicts = { ...s.conflicts }
  delete conflicts[field]
  return { ...s, pending: { ...s.pending, [field]: { ...s.pending[field], baseRev: c.rev } }, conflicts }
}

/** Use the saved value and drop my unsaved edit. */
export function acceptTheirs(s: SharedState, field: string): SharedState {
  const c = s.conflicts[field]
  if (!c) return s
  const pending = { ...s.pending }
  delete pending[field]
  const conflicts = { ...s.conflicts }
  delete conflicts[field]
  return { ...s, values: setValue(s.values, field, c.theirs), revs: { ...s.revs, [field]: c.rev }, pending, conflicts }
}

/**
 * Brings in the authoritative row (first load, reconnect, Clear All from someone else).
 * Unsaved local edits survive if their field did not change meanwhile; otherwise they
 * become conflicts. Nothing newer is ever overwritten.
 */
export function mergeServer(s: SharedState, row: ServerDraft): SharedState {
  const server = fromServer(row)
  if (server.version < s.version && s.date === server.date) return s
  let next: SharedState = { ...server, pending: {}, conflicts: { ...s.conflicts } }
  for (const [field, mine] of Object.entries(s.pending)) {
    const serverRev = server.revs[field] ?? 0
    const theirs = str(server.values[field as keyof FieldValues])
    if (serverRev === mine.baseRev || theirs === mine.value) {
      next = { ...next, values: setValue(next.values, field, mine.value), pending: { ...next.pending, [field]: { value: mine.value, baseRev: serverRev } } }
    } else {
      next = {
        ...next,
        values: setValue(next.values, field, mine.value),
        pending: { ...next.pending, [field]: mine },
        conflicts: { ...next.conflicts, [field]: { theirs, rev: serverRev, editor: str(row.field_editors?.[field]) || undefined } },
      }
    }
  }
  return next
}
