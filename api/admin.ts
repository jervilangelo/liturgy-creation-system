/*
 * ECCM Workspace
 * Copyright (c) 2026. All rights reserved.
 * Proprietary software intended for authorized internal use by ECC Manila. Unauthorized copying,
 * redistribution, scraping, automated data extraction, and commercial use are prohibited.
 */
import { json } from '../server/auth.js'
import { authorizeAdmin, HistoryUnavailable, isAdminToken, readHistory, revokeSession } from '../server/adminAuth.js'
import { HistoryFormatError } from '../shared/assignmentHistory.js'
import { attemptStatus, beginAttempt, clientAddress, finishAttempt, guardConfig, guardKeys, passwordGrant } from '../server/loginGuard.js'
import { rateLimit } from '../server/rateLimit.js'
import { LOGIN_MESSAGES, type LoginResponse, type LoginStatus } from '../shared/loginPolicy.js'

/**
 * Admin Console endpoints.
 *   POST /api/admin?action=login   {email, password}: administrator sign-in, with the same
 *                                  server-enforced cooldowns as the workspace (separate counters).
 *   GET  /api/admin?action=status&u=<email>: the sign-in cooldown in force, if any.
 *   GET  /api/admin?action=history[&fresh=1]: the Service Planning schedule (read only), for
 *                                  administrators only. Cached for five minutes per server.
 * Volunteer changes go straight to the database functions, which check administrator access.
 */
const cooldown = (retryAt: string, serverNow: string): Response => {
  const seconds = Math.max(1, Math.ceil((Date.parse(retryAt) - Date.parse(serverNow)) / 1000))
  return json({ ok: false, code: 'cooldown', error: LOGIN_MESSAGES.cooldown, retryAt, serverNow } satisfies LoginResponse, 429, { 'retry-after': String(seconds) })
}
const unavailable = () => json({ ok: false, code: 'unavailable', error: LOGIN_MESSAGES.unavailable } satisfies LoginResponse, 503)

async function login(request: Request): Promise<Response> {
  const burst = rateLimit(request, 'admin-login', 20)
  if (!burst.ok) {
    const now = new Date()
    return cooldown(new Date(now.getTime() + burst.retryAfter * 1000).toISOString(), now.toISOString())
  }
  const body = (await request.json().catch(() => null)) as { email?: unknown; password?: unknown } | null
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
  const password = typeof body?.password === 'string' ? body.password : ''
  if (!email || !password || email.length > 200 || password.length > 512) return json({ ok: false, code: 'missing', error: 'Enter the administrator email and password.' } satisfies LoginResponse, 400)
  const config = guardConfig()
  if (!config) return unavailable()
  // Separate counters from the workspace sign-in: the account key is namespaced.
  const keys = guardKeys(config, clientAddress(request), `admin\n${email}`)
  let begin
  try {
    begin = await beginAttempt(config, keys)
  } catch (e) {
    console.error('admin login: guard unavailable:', (e as Error).message)
    return unavailable()
  }
  if (!begin.allowed) return cooldown(begin.retryAt, begin.serverNow)

  let check = await passwordGrant(config, email, password)
  if (check.result === 'success') {
    // The right password is not enough: the account must be an administrator.
    const admin = await isAdminToken(process.env, check.session.access_token)
    if (admin === null) {
      await revokeSession(process.env, check.session.access_token)
      check = { result: 'error' }
    } else if (!admin) {
      await revokeSession(process.env, check.session.access_token)
      console.warn('admin login: valid credentials for a non-administrator account')
      check = { result: 'invalid' }
    }
  }
  const outcome = check.result === 'success' ? 'success' : check.result === 'invalid' ? 'failure' : 'error'
  try {
    await finishAttempt(config, keys, begin.attempt, outcome)
  } catch (e) {
    console.error('admin login: could not record the outcome:', (e as Error).message)
  }
  if (check.result === 'success') return json({ ok: true, session: check.session } satisfies LoginResponse)
  if (check.result === 'error') return unavailable()
  if (begin.retryAt) return cooldown(begin.retryAt, begin.serverNow)
  const error = begin.remaining === 1 ? LOGIN_MESSAGES.lastTry : LOGIN_MESSAGES.invalid
  return json({ ok: false, code: 'invalid', error, remaining: begin.remaining } satisfies LoginResponse, 401)
}

/** The cooldown in force for this client and administrator email, so a reload shows the real time. */
async function status(request: Request): Promise<Response> {
  const burst = rateLimit(request, 'admin-status', 60)
  if (!burst.ok) return json({ error: 'Too many requests.' }, 429, { 'retry-after': String(burst.retryAfter) })
  const config = guardConfig()
  if (!config) return unavailable()
  const email = (new URL(request.url).searchParams.get('u') ?? '').trim().toLowerCase().slice(0, 200)
  try {
    const s = await attemptStatus(config, guardKeys(config, clientAddress(request), `admin\n${email}`))
    return json({ cooldown: s.retryAt ? { retryAt: s.retryAt } : null, serverNow: s.serverNow } satisfies LoginStatus)
  } catch {
    return unavailable()
  }
}

export async function POST(request: Request): Promise<Response> {
  const action = new URL(request.url).searchParams.get('action')
  if (action === 'login') return login(request)
  return json({ error: 'Unknown action.' }, 400)
}

export async function GET(request: Request): Promise<Response> {
  const action = new URL(request.url).searchParams.get('action')
  if (action === 'status') return status(request)
  if (action !== 'history') return json({ error: 'Unknown action.' }, 400)
  const fresh = new URL(request.url).searchParams.get('fresh') === '1'
  const limited = rateLimit(request, fresh ? 'admin-history-fresh' : 'admin-history', fresh ? 6 : 30)
  if (!limited.ok) return json({ error: 'Too many refreshes. Wait a moment and try again.' }, 429, { 'retry-after': String(limited.retryAfter) })
  const auth = await authorizeAdmin(request)
  if (!auth.ok) return json({ error: auth.error }, auth.status)
  try {
    return json(await readHistory(request, fresh))
  } catch (e) {
    if (e instanceof HistoryUnavailable || e instanceof HistoryFormatError) return json({ error: e.message }, 502)
    console.error('admin history:', (e as Error).message)
    return json({ error: 'The schedule could not be read. Try again.' }, 502)
  }
}
