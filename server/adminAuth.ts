/*
 * ECCM Workspace
 * Copyright (c) 2026. All rights reserved.
 * Proprietary software intended for authorized internal use by ECC Manila. Unauthorized copying,
 * redistribution, scraping, automated data extraction, and commercial use are prohibited.
 */
import { createHash } from 'node:crypto'
import { parseRevised, type ParsedHistory } from '../shared/assignmentHistory.js'
import { googleAuth, googleToken } from './googleSheets.js'
import { securityObserve } from './monitor.js'

/**
 * Admin Console server helpers. An administrator is a Supabase Auth user listed in
 * public.workspace_admins; the database itself answers is_workspace_admin() for the caller's own
 * token, so nothing the browser sends can claim the role.
 */
export type AdminAuth = { ok: true; userId: string; token: string } | { ok: false; status: 401 | 403 | 503; error: string }

const cache = new Map<string, { userId: string; until: number }>()

export async function authorizeAdmin(request: Request, env: NodeJS.ProcessEnv = process.env): Promise<AdminAuth> {
  const result = await checkAdmin(request, env)
  if (!result.ok && result.status !== 503) await securityObserve(request, { kind: 'admin-api-denied', category: 'authorization', severity: 'medium', status: result.status, signal: 'admin_denied', action: 'blocked' }, env)
  return result
}

async function checkAdmin(request: Request, env: NodeJS.ProcessEnv): Promise<AdminAuth> {
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL)?.replace(/\/$/, '')
  const key = env.SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY
  if (!url || !key) return { ok: false, status: 503, error: 'Sign-in is not configured on this server.' }
  const token = /^Bearer (.+)$/.exec(request.headers.get('authorization') ?? '')?.[1]
  if (!token || token.length > 4096) return { ok: false, status: 401, error: 'Sign in to continue.' }
  const id = createHash('sha256').update(token).digest('hex')
  const hit = cache.get(id)
  if (hit && hit.until > Date.now()) return { ok: true, userId: hit.userId, token }
  const headers = { apikey: key, authorization: `Bearer ${token}`, 'content-type': 'application/json' }
  const user = await fetch(`${url}/auth/v1/user`, { headers, signal: AbortSignal.timeout(8000) }).catch(() => null)
  if (!user) return { ok: false, status: 503, error: 'Could not reach the sign-in service.' }
  if (!user.ok) return { ok: false, status: 401, error: 'Your session ended. Sign in again.' }
  const { id: userId } = (await user.json()) as { id?: string }
  const check = await fetch(`${url}/rest/v1/rpc/is_workspace_admin`, { method: 'POST', headers, body: '{}', signal: AbortSignal.timeout(8000) }).catch(() => null)
  if (!check?.ok) return { ok: false, status: 503, error: 'Could not confirm administrator access.' }
  if ((await check.json()) !== true || !userId) return { ok: false, status: 403, error: 'Administrator access required.' }
  if (cache.size > 200) cache.clear()
  cache.set(id, { userId, until: Date.now() + 60_000 })
  return { ok: true, userId, token }
}

/** Revokes a session the server itself created but must not hand out (a non-administrator). */
export async function revokeSession(env: NodeJS.ProcessEnv, accessToken: string) {
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL)?.replace(/\/$/, '')
  const key = env.SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY
  if (!url || !key) return
  await fetch(`${url}/auth/v1/logout?scope=local`, { method: 'POST', headers: { apikey: key, authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(8000) }).catch(() => {})
}

/** Membership check for a fresh access token, without caching. */
export async function isAdminToken(env: NodeJS.ProcessEnv, accessToken: string): Promise<boolean | null> {
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL)?.replace(/\/$/, '')
  const key = env.SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY
  if (!url || !key) return null
  const res = await fetch(`${url}/rest/v1/rpc/is_workspace_admin`, {
    method: 'POST',
    headers: { apikey: key, authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
    body: '{}',
    signal: AbortSignal.timeout(8000),
  }).catch(() => null)
  if (!res?.ok) return null
  return (await res.json()) === true
}

// ---- the Service Planning workbook, read only ----

/** The live workbook's Revised worksheet; a copy (Preview) is found by its title. */
export const REVISED_SHEET_ID = 1894640268
const READONLY = 'https://www.googleapis.com/auth/spreadsheets.readonly'

export interface HistoryPayload extends ParsedHistory {
  fetchedAt: string
  source: { title: string; worksheet: string; sheetId: number; url: string }
}

let cached: { at: number; key: string; data: HistoryPayload } | null = null
const TTL = 5 * 60_000

export class HistoryUnavailable extends Error {}

export async function readHistory(request: Request, fresh: boolean, env: NodeJS.ProcessEnv = process.env): Promise<HistoryPayload & { cached: boolean }> {
  const id = env.MINISTRY_SCHEDULE_SPREADSHEET_ID
  const auth = googleAuth(request, env)
  if (!id || !auth) throw new HistoryUnavailable('The Service Planning spreadsheet is not configured on this server.')
  if (!fresh && cached && cached.key === id && Date.now() - cached.at < TTL) return { ...cached.data, cached: true }
  const token = await googleToken(auth, READONLY).catch(() => {
    throw new HistoryUnavailable('Could not get read access to Google Sheets.')
  })
  const get = async <T,>(path: string): Promise<T> => {
    const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${id}${path}`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15_000) }).catch(() => null)
    if (!res) throw new HistoryUnavailable('Google Sheets did not respond. Try again.')
    if (res.status === 403 || res.status === 404) throw new HistoryUnavailable(`The Service Planning spreadsheet can't be opened by the app (Google answered ${res.status}). Check that it is still shared with the app's service account.`)
    if (!res.ok) throw new HistoryUnavailable(`Google Sheets answered ${res.status}. Try again.`)
    return (await res.json()) as T
  }
  const meta = await get<{ properties: { title: string }; sheets: { properties: { sheetId: number; title: string } }[] }>('?fields=properties(title),sheets(properties(sheetId,title))')
  const sheet = meta.sheets.find((s) => s.properties.sheetId === REVISED_SHEET_ID) ?? meta.sheets.find((s) => s.properties.title === 'Revised')
  if (!sheet) throw new HistoryUnavailable('The Revised worksheet was not found in the Service Planning spreadsheet.')
  const range = encodeURIComponent(`'${sheet.properties.title.replace(/'/g, "''")}'!1:48`)
  const grid = await get<{ sheets: { data: { rowData?: { values?: { formattedValue?: string; effectiveValue?: object }[] }[] }[] }[] }>(
    `?ranges=${range}&includeGridData=true&fields=${encodeURIComponent('sheets(data(rowData(values(formattedValue,effectiveValue))))')}`,
  )
  const parsed = parseRevised(grid.sheets[0]?.data[0]?.rowData ?? [])
  const data: HistoryPayload = {
    ...parsed,
    fetchedAt: new Date().toISOString(),
    source: { title: meta.properties.title, worksheet: sheet.properties.title, sheetId: sheet.properties.sheetId, url: `https://docs.google.com/spreadsheets/d/${id}/edit#gid=${sheet.properties.sheetId}` },
  }
  cached = { at: Date.now(), key: id, data }
  return { ...data, cached: false }
}

export function resetHistoryCacheForTests() {
  cached = null
}
