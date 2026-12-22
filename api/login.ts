/*
 * ECCM Workspace
 * Copyright (c) 2026. All rights reserved.
 * Proprietary software intended for authorized internal use by ECC Manila. Unauthorized copying,
 * redistribution, scraping, automated data extraction, and commercial use are prohibited.
 */
import { json } from '../server/auth.js'
import { attemptStatus, beginAttempt, clientAddress, finishAttempt, guardConfig, guardKeys, verifyPassword } from '../server/loginGuard.js'
import { rateLimit } from '../server/rateLimit.js'
import { securityObserve } from '../server/monitor.js'
import { LOGIN_MESSAGES, type LoginResponse, type LoginStatus } from '../shared/loginPolicy.js'

/**
 * POST /api/login {username, password}: sign-in with server-enforced brute-force protection.
 * Three failures in a row (per client and account) start a cooldown that doubles with each
 * further failure, up to an hour; see shared/loginPolicy.ts. The answer never says whether a
 * username exists. GET /api/login?u=<username> reports the cooldown in force, so a reloaded
 * page shows the real remaining time.
 */
const cooldown = (retryAt: string, serverNow: string, status = 429): Response => {
  const seconds = Math.max(1, Math.ceil((Date.parse(retryAt) - Date.parse(serverNow)) / 1000))
  const body: LoginResponse = { ok: false, code: 'cooldown', error: LOGIN_MESSAGES.cooldown, retryAt, serverNow }
  return json(body, status, { 'retry-after': String(seconds) })
}
const unavailable = () => json({ ok: false, code: 'unavailable', error: LOGIN_MESSAGES.unavailable } satisfies LoginResponse, 503)

export async function POST(request: Request): Promise<Response> {
  // A per-instance burst cap in front of the persistent limits; it never counts as a failure.
  const burst = rateLimit(request, 'login', 20)
  if (!burst.ok) {
    const now = new Date()
    return cooldown(new Date(now.getTime() + burst.retryAfter * 1000).toISOString(), now.toISOString())
  }
  const body = (await request.json().catch(() => null)) as { username?: unknown; password?: unknown } | null
  const username = typeof body?.username === 'string' ? body.username : ''
  const password = typeof body?.password === 'string' ? body.password : ''
  if (!username.trim() || !password || username.length > 100 || password.length > 512) {
    return json({ ok: false, code: 'missing', error: LOGIN_MESSAGES.missing } satisfies LoginResponse, 400)
  }

  const config = guardConfig()
  if (!config) {
    console.error('login: sign-in protection is not configured')
    return unavailable()
  }
  const keys = guardKeys(config, clientAddress(request), username)

  let begin
  try {
    begin = await beginAttempt(config, keys)
  } catch (e) {
    console.error('login: guard unavailable:', (e as Error).message)
    return unavailable() // fail closed: no unlimited attempts while the limiter is down
  }
  if (!begin.allowed) {
    await securityObserve(request, { kind: 'login-refused-cooldown', category: 'authentication', severity: 'low', status: 429, signal: 'unauthorized', action: 'blocked', reason: 'Attempt during an active sign-in cooldown' })
    return cooldown(begin.retryAt, begin.serverNow)
  }

  const check = await verifyPassword(config, username, password)
  const outcome = check.result === 'success' ? 'success' : check.result === 'invalid' ? 'failure' : 'error'
  try {
    await finishAttempt(config, keys, begin.attempt, outcome)
  } catch (e) {
    console.error('login: could not record the outcome:', (e as Error).message)
  }

  if (check.result === 'success') return json({ ok: true, session: check.session } satisfies LoginResponse)
  if (check.result === 'error') return unavailable()
  await securityObserve(request, begin.retryAt
    ? { kind: 'login-cooldown-started', category: 'authentication', severity: 'medium', status: 429, signal: 'unauthorized', action: 'blocked', reason: `Workspace sign-in cooldown after ${begin.failures} failures` }
    : { kind: 'login-failed', category: 'authentication', severity: 'low', status: 401, signal: 'unauthorized', action: 'blocked' })
  if (begin.retryAt) return cooldown(begin.retryAt, begin.serverNow)
  const error = begin.remaining === 1 ? LOGIN_MESSAGES.lastTry : LOGIN_MESSAGES.invalid
  return json({ ok: false, code: 'invalid', error, remaining: begin.remaining } satisfies LoginResponse, 401)
}

export async function GET(request: Request): Promise<Response> {
  const burst = rateLimit(request, 'login-status', 60)
  if (!burst.ok) return json({ error: 'Too many requests.' }, 429, { 'retry-after': String(burst.retryAfter) })
  const config = guardConfig()
  if (!config) return unavailable()
  const username = (new URL(request.url).searchParams.get('u') ?? '').slice(0, 100)
  try {
    const status = await attemptStatus(config, guardKeys(config, clientAddress(request), username))
    return json({ cooldown: status.retryAt ? { retryAt: status.retryAt } : null, serverNow: status.serverNow } satisfies LoginStatus)
  } catch (e) {
    console.error('login: guard unavailable:', (e as Error).message)
    return unavailable()
  }
}
