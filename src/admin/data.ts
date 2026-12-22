import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { AdminRole, Declaration, ParsedHistory, Volunteer } from '../../shared/assignmentHistory'
import { LOGIN_MESSAGES, type LoginResponse, type LoginStatus } from '../../shared/loginPolicy'

/**
 * The Admin Console's own Supabase client. Its session is stored under a different key and in
 * sessionStorage, so it never touches the workspace session and ends when the tab is closed.
 * Every change it makes goes through database functions that check administrator access.
 */
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined
export const adminDb: SupabaseClient | null =
  url && key
    ? createClient(url, key, {
        auth: { storageKey: 'eccm-admin-session', storage: window.sessionStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
      })
    : null

const api = (q: string) => `${import.meta.env.BASE_URL}api/admin?${q}`
const toLocal = (retryAt: string, serverNow: string) => Date.now() + (Date.parse(retryAt) - Date.parse(serverNow))

export type AdminSignIn =
  | { ok: true }
  | { ok: false; kind: 'invalid' | 'lastTry' | 'missing' | 'unavailable'; message: string }
  | { ok: false; kind: 'cooldown'; message: string; until: number }

export async function adminSignIn(email: string, password: string, onStage: (s: 'verify' | 'session') => void): Promise<AdminSignIn> {
  if (!adminDb) return { ok: false, kind: 'unavailable', message: 'Administrator sign-in is not available on this site.' }
  if (!email.trim() || !password) return { ok: false, kind: 'missing', message: 'Enter the administrator email and password.' }
  onStage('verify')
  const res = await fetch(api('action=login'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) }).catch(() => null)
  const body = (await res?.json().catch(() => null)) as LoginResponse | null
  if (!res || !body) return { ok: false, kind: 'unavailable', message: LOGIN_MESSAGES.unavailable }
  if (body.ok) {
    onStage('session')
    const { error } = await adminDb.auth.setSession(body.session)
    if (error) return { ok: false, kind: 'unavailable', message: LOGIN_MESSAGES.unavailable }
    sessionStorage.setItem('eccm-admin-since', String(Date.now()))
    return { ok: true }
  }
  if (body.code === 'cooldown') return { ok: false, kind: 'cooldown', message: body.error, until: toLocal(body.retryAt, body.serverNow) }
  if (body.code === 'invalid') return { ok: false, kind: body.remaining === 1 ? 'lastTry' : 'invalid', message: body.error }
  return { ok: false, kind: body.code, message: body.error }
}

export async function adminCooldown(email: string): Promise<number | null> {
  const res = await fetch(api('action=status&u=' + encodeURIComponent(email.trim()))).catch(() => null)
  const body = (await res?.json().catch(() => null)) as LoginStatus | null
  if (!res?.ok || !body?.cooldown) return null
  const until = toLocal(body.cooldown.retryAt, body.serverNow)
  return until > Date.now() ? until : null
}

export async function adminSignOut() {
  sessionStorage.removeItem('eccm-admin-since')
  sessionStorage.removeItem(HISTORY_KEY)
  await adminDb?.auth.signOut({ scope: 'local' })
}

/** The signed-in administrator, confirmed by the database (never by anything the browser says). */
export async function confirmAdmin(): Promise<{ label: string } | null> {
  if (!adminDb) return null
  const { data } = await adminDb.auth.getSession()
  if (!data.session) return null
  const { data: me, error } = await adminDb.rpc('admin_guard')
  if (error || !me) return null
  return { label: (me as { label: string }).label }
}

// ---- volunteers ----

const ROLE_ORDER: AdminRole[] = ['scripture_reader', 'service_leader']
export async function loadVolunteers(): Promise<Volunteer[]> {
  if (!adminDb) throw new Error('Not available')
  const [people, roles, aliases] = await Promise.all([
    adminDb.from('workspace_volunteers').select('id, display_name, active, display_order, notes').order('display_order').order('display_name'),
    adminDb.from('workspace_volunteer_roles').select('volunteer_id, role, active, eligible_from, eligible_until'),
    adminDb.from('workspace_volunteer_aliases').select('id, volunteer_id, alias, normalized').order('alias'),
  ])
  const error = people.error ?? roles.error ?? aliases.error
  if (error) throw new Error(error.message)
  return (people.data ?? []).map((p) => ({
    id: p.id,
    name: p.display_name,
    active: p.active,
    order: p.display_order,
    notes: p.notes,
    roles: (roles.data ?? []).filter((r) => r.volunteer_id === p.id).sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role)).map((r) => ({ role: r.role, active: r.active, from: r.eligible_from, until: r.eligible_until })),
    aliases: (aliases.data ?? []).filter((a) => a.volunteer_id === p.id).map((a) => ({ id: a.id, alias: a.alias, normalized: a.normalized })),
  }))
}

export interface VolunteerInput {
  id?: string
  name: string
  active: boolean
  order?: number
  notes: string
  roles: { role: AdminRole; active: boolean; from: string | null; until: string | null }[]
}
const rpc = async <T,>(name: string, args: object): Promise<T> => {
  if (!adminDb) throw new Error('Not available')
  const { data, error } = await adminDb.rpc(name, args)
  if (error) throw new Error(error.message)
  return data as T
}
export const saveVolunteer = (v: VolunteerInput) => rpc('admin_save_volunteer', { p: v })
export const setVolunteerActive = (id: string, active: boolean) => rpc('admin_set_volunteer_active', { p_id: id, p_active: active })
export const reorderVolunteers = (ids: string[]) => rpc('admin_reorder_volunteers', { p_ids: ids })
export const addAlias = (volunteer: string, alias: string) => rpc('admin_add_alias', { p_volunteer: volunteer, p_alias: alias })
export const removeAlias = (id: string) => rpc('admin_remove_alias', { p_alias: id })

export interface AuditEntry {
  id: number
  action: string
  target: string | null
  admin_label: string | null
  at: string
}
export async function loadAudit(limit = 12): Promise<AuditEntry[]> {
  if (!adminDb) return []
  const { data, error } = await adminDb.from('workspace_admin_audit_log').select('id, action, target, admin_label, at').order('at', { ascending: false }).limit(limit)
  if (error) throw new Error(error.message)
  return data ?? []
}

export async function loadDeclarations(): Promise<Declaration[]> {
  if (!adminDb) return []
  const { data } = await adminDb.from('member_unavailability').select('member, start_date, end_date')
  return (data ?? []).map((d) => ({ member: d.member, start: d.start_date, end: d.end_date }))
}

// ---- the schedule (read only) ----

export interface HistoryData extends ParsedHistory {
  fetchedAt: string
  source: { title: string; worksheet: string; sheetId: number; url: string }
}
const HISTORY_KEY = 'eccm-admin-history'
/** The last schedule read successfully in this tab, shown (marked as possibly outdated) if a refresh fails. */
export function lastHistory(): HistoryData | null {
  try {
    return JSON.parse(sessionStorage.getItem(HISTORY_KEY) ?? 'null')
  } catch {
    return null
  }
}
export async function fetchHistory(fresh: boolean): Promise<HistoryData> {
  if (!adminDb) throw new Error('Not available')
  const { data } = await adminDb.auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new Error('Your admin session ended. Sign in again.')
  const res = await fetch(api('action=history' + (fresh ? '&fresh=1' : '')), { headers: { authorization: `Bearer ${token}` } }).catch(() => null)
  if (!res) throw new Error('Could not reach ECCM Workspace. Check the connection and try again.')
  const body = (await res.json().catch(() => ({}))) as HistoryData & { error?: string }
  if (!res.ok) throw new Error(body.error ?? 'The schedule could not be read.')
  try {
    sessionStorage.setItem(HISTORY_KEY, JSON.stringify(body))
  } catch {
    /* storage full or blocked: keep it in memory only */
  }
  return body
}
