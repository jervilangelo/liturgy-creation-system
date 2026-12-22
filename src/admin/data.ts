import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { LOV_ROLES, type Declaration, type LovRole, type ParsedHistory, type Volunteer } from '../../shared/assignmentHistory'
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

const ROLE_ORDER: string[] = [...LOV_ROLES]
export async function loadVolunteers(): Promise<Volunteer[]> {
  if (!adminDb) throw new Error('Not available')
  const [people, roles, aliases] = await Promise.all([
    adminDb.from('workspace_volunteers').select('id, display_name, active, display_order, notes').order('display_order').order('display_name'),
    adminDb.from('workspace_volunteer_roles').select('volunteer_id, role, active, eligible_from, eligible_until, display_label, display_order, updated_at'),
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
    roles: (roles.data ?? []).filter((r) => r.volunteer_id === p.id).sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role)).map((r) => ({ role: r.role, active: r.active, from: r.eligible_from, until: r.eligible_until, label: r.display_label, order: r.display_order, updatedAt: r.updated_at })),
    aliases: (aliases.data ?? []).filter((a) => a.volunteer_id === p.id).map((a) => ({ id: a.id, alias: a.alias, normalized: a.normalized })),
  }))
}

export interface VolunteerInput {
  id?: string
  name: string
  active: boolean
  order?: number
  notes: string
  roles: { role: LovRole; active: boolean; from: string | null; until: string | null; label?: string | null }[]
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

export interface AuditDetail extends AuditEntry { previous: unknown; updated: unknown }
export async function loadAuditDetail(limit = 300): Promise<AuditDetail[]> {
  if (!adminDb) return []
  const { data, error } = await adminDb.from('workspace_admin_audit_log').select('id, action, target, admin_label, at, previous, updated').order('at', { ascending: false }).limit(limit)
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

// ---- workspace intelligence (read only unless stated) ----

const authed = async (q: string, init: RequestInit = {}) => {
  if (!adminDb) throw new Error('Not available')
  const { data } = await adminDb.auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new Error('Your admin session ended. Sign in again.')
  const res = await fetch(api(q), { ...init, headers: { ...init.headers, authorization: `Bearer ${token}`, 'content-type': 'application/json' } }).catch(() => null)
  if (!res) throw new Error('Could not reach ECCM Workspace. Check the connection and try again.')
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw Object.assign(new Error((body as { error?: string }).error ?? `Request failed (${res.status}).`), { code: (body as { code?: string }).code ?? null, status: res.status })
  return body
}

export interface WorkspaceSummary {
  liturgies: number
  liturgiesAll: number
  liturgiesThisMonth: number
  bulletins: number
  reviews: number
  remindersPending: number
  syncAttention: number
  publishFailed: number
  monthly: { month: string; liturgies: number; bulletins: number; reviews: number }[]
  sunday: {
    liturgy: { template: string; assignments: Record<string, string>; songs: Record<string, string>; sync: string; syncedAt: string | null; version: number } | null
    draft: { template: string; values: Record<string, string>; status: string; updatedAt: string } | null
    bulletin: boolean
  }
  recent: { at: string; module: string; text: string; status: string; actor: string }[]
  kids: { expenses: number } | null
}
export const loadSummary = (from: string | null, to: string | null, sunday: string) => rpc<WorkspaceSummary>('admin_workspace_summary', { p_from: from, p_to: to, p_sunday: sunday })
export const loadSongUsage = () => rpc<import('./songs').SavedLiturgy[]>('admin_song_usage', {})
export const reorderRole = (role: string, ids: string[]) => rpc('admin_reorder_role', { p_role: role, p_ids: ids })

export interface SyncEvent { at: string; operation: string; source: string; destination: string; status: string; duration: number | null; detail: string | null; correlation: string | null; retries: number; kind: string }
export const loadSyncHistory = (since: string) => rpc<SyncEvent[]>('admin_sync_history', { p_since: since })

export interface HealthRow { id: number; at: string; integration: string; status: string; latency_ms: number | null; detail: string | null; trigger: string }
export async function loadHealthHistory(since: string): Promise<HealthRow[]> {
  if (!adminDb) return []
  const { data, error } = await adminDb.from('workspace_health_checks').select('id, at, integration, status, latency_ms, detail, trigger').gte('at', since).order('at', { ascending: false }).limit(2000)
  if (error) throw new Error(error.message)
  return data ?? []
}
export interface HealthResult { id: string; name: string; status: string; latency: number | null; detail: string | null; checkedAt: string }
export const runHealth = () => authed('action=health', { method: 'POST', body: '{}' }) as Promise<{ results: HealthResult[] }>
/** Opens a realtime channel from this browser and reports how it went. */
export async function testRealtime(): Promise<{ status: string; latency: number | null; detail: string | null }> {
  if (!adminDb) throw new Error('Not available')
  const start = performance.now()
  const channel = adminDb.channel('admin-health-' + Math.random().toString(36).slice(2))
  const outcome = await new Promise<{ status: string; latency: number | null; detail: string | null }>((resolve) => {
    const timer = setTimeout(() => resolve({ status: 'unavailable', latency: null, detail: 'No realtime connection within 8 seconds' }), 8000)
    channel.subscribe((s) => {
      if (s === 'SUBSCRIBED') { clearTimeout(timer); const l = Math.round(performance.now() - start); resolve({ status: l > 3000 ? 'degraded' : 'operational', latency: l, detail: null }) }
      if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT') { clearTimeout(timer); resolve({ status: 'unavailable', latency: null, detail: 'Realtime ' + s.toLowerCase().replace('_', ' ') }) }
    })
  })
  void adminDb.removeChannel(channel)
  await authed('action=health-report', { method: 'POST', body: JSON.stringify(outcome) }).catch(() => {})
  return outcome
}

export interface SongsPayload { songs: import('../../shared/songs').Song[]; chords: import('../../shared/chords').ChordFile[] | null; chordsError: string | null; fetchedAt: string }
let songsCache: { at: number; p: Promise<SongsPayload> } | null = null
/** The SongList and chord listing, shared by the console pages for five minutes. */
export function fetchSongs(fresh = false): Promise<SongsPayload> {
  if (!fresh && songsCache && Date.now() - songsCache.at < 5 * 60_000) return songsCache.p
  const p = authed('action=songs') as Promise<SongsPayload>
  songsCache = { at: Date.now(), p }
  p.catch(() => { if (songsCache?.p === p) songsCache = null })
  return p
}
export const myClient = () => authed('action=client') as Promise<{ key: string | null; mask: string }>

export interface SecurityEvent {
  id: number; first_at: string; last_at: string; category: string; kind: string; severity: string; confidence: string | null; client_key: string; client_mask: string
  user_agent: string | null; method: string | null; path: string; status: number | null; count: number; reason: string | null; action: string; account: string | null; incident_id: number | null; reviewed: boolean
}
export interface Incident { id: number; opened_at: string; last_at: string; kind: string; severity: string; confidence: string; client_key: string; client_mask: string; summary: string; events: number; status: string; reviewed_by: string | null; reviewed_at: string | null }
export interface Restriction { id: number; client_key: string; client_mask: string; reason: string; source: string; created_at: string; created_by: string | null; expires_at: string; lifted_at: string | null; lifted_by: string | null }
export async function loadSecurity(since: string): Promise<{ events: SecurityEvent[]; incidents: Incident[]; restrictions: Restriction[] }> {
  if (!adminDb) return { events: [], incidents: [], restrictions: [] }
  const [e, i, r] = await Promise.all([
    adminDb.from('workspace_security_events').select('*').gte('last_at', since).order('last_at', { ascending: false }).limit(1000),
    adminDb.from('workspace_security_incidents').select('*').order('last_at', { ascending: false }).limit(200),
    adminDb.from('workspace_security_restrictions').select('*').order('created_at', { ascending: false }).limit(200),
  ])
  const error = e.error ?? i.error ?? r.error
  if (error) throw new Error(error.message)
  return { events: e.data ?? [], incidents: i.data ?? [], restrictions: r.data ?? [] }
}
export async function openIncidents(): Promise<number> {
  if (!adminDb) return 0
  const { count } = await adminDb.from('workspace_security_incidents').select('id', { count: 'exact', head: true }).eq('status', 'open')
  return count ?? 0
}
export const restrictClient = (key: string, mask: string, reason: string, hours: number, own: string) => rpc('admin_restrict_client', { p_client: key, p_mask: mask, p_reason: reason, p_hours: hours, p_own_client: own })
export const liftRestriction = (id: number) => rpc('admin_lift_restriction', { p_id: id })
export const reviewIncident = (id: number, status: 'acknowledged' | 'resolved' | 'open') => rpc('admin_review_incident', { p_id: id, p_status: status })
// ---- login accounts (server side, with recent re-authentication) ----
export interface Account { id: string; email: string; username: string | null; kind: 'workspace' | 'admin'; active: boolean; createdAt: string | null; lastSignIn: string | null; shared: boolean }
export const loadAccounts = () => authed('action=accounts') as Promise<{ accounts: Account[]; me: string }>
let reauthToken: { token: string; until: number } | null = null
export const hasReauth = () => !!reauthToken && reauthToken.until > Date.now() + 15_000
export async function reauthenticate(password: string) {
  const r = (await authed('action=reauth', { method: 'POST', body: JSON.stringify({ password }) })) as { reauth: string; validFor: number }
  reauthToken = { token: r.reauth, until: Date.now() + r.validFor * 1000 }
}
const accountCall = (action: string, body: object) => {
  if (!hasReauth()) return Promise.reject(Object.assign(new Error('Confirm your administrator password to continue.'), { code: 'reauth' }))
  return authed(`action=${action}`, { method: 'POST', body: JSON.stringify({ ...body, reauth: reauthToken!.token }) })
}
export const createAccount = (a: { identifier: string; kind: 'workspace' | 'admin'; password: string; active: boolean; confirmAdmin?: boolean }) => accountCall('account-create', a) as Promise<{ account: Account }>
export const setAccountPassword = (id: string, password: string, revoke: boolean) => accountCall('account-password', { id, password, revoke })
export const setAccountActive = (id: string, active: boolean) => accountCall('account-status', { id, active })
export const revokeAccountSessions = (id: string) => accountCall('account-revoke', { id }) as Promise<{ ended: number }>

// ---- planner profiles (the "Who is planning?" identities) ----
export interface Planner { id: string; display_name: string; avatar_path: string | null; is_active: boolean; display_order: number; updated_at: string }
export async function loadPlanners(): Promise<Planner[]> {
  if (!adminDb) return []
  const { data, error } = await adminDb.from('planner_profiles').select('id, display_name, avatar_path, is_active, display_order, updated_at').order('display_order')
  if (error) throw new Error(error.message)
  return data ?? []
}
export const savePlanner = (p: { id?: string; name: string; active?: boolean }) => rpc<{ id: string }>('admin_save_planner', { p })
export const reorderPlanners = (ids: string[]) => rpc('admin_reorder_planners', { p_ids: ids })
/** Uploads a processed picture, points the planner at it, then removes the picture it replaced. */
export async function setPlannerPicture(id: string, picture: Blob | null): Promise<void> {
  if (!adminDb) throw new Error('Not available')
  let path: string | null = null
  if (picture) {
    path = `${id}/${crypto.randomUUID()}.${picture.type === 'image/png' ? 'png' : picture.type === 'image/jpeg' ? 'jpg' : 'webp'}`
    const { error } = await adminDb.storage.from('planner-avatars').upload(path, picture, { contentType: picture.type, cacheControl: '3600', upsert: false })
    if (error) throw new Error(`The picture could not be uploaded. ${error.message}`)
  }
  let old: string | null
  try {
    old = await rpc<string | null>('admin_set_planner_avatar', { p_id: id, p_path: path })
  } catch (e) {
    if (path) await adminDb.storage.from('planner-avatars').remove([path])
    throw e
  }
  if (old) await adminDb.storage.from('planner-avatars').remove([old])
}
const signed = new Map<string, { url: string; until: number }>()
export async function plannerPictureUrl(path: string): Promise<string | null> {
  if (!adminDb) return null
  const hit = signed.get(path)
  if (hit && hit.until > Date.now()) return hit.url
  const { data } = await adminDb.storage.from('planner-avatars').createSignedUrl(path, 3600)
  if (!data?.signedUrl) return null
  signed.set(path, { url: data.signedUrl, until: Date.now() + 3000_000 })
  return data.signedUrl
}