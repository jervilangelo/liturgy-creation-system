/*
 * ECCM Workspace
 * Copyright (c) 2026. All rights reserved.
 * Proprietary software intended for authorized internal use by ECC Manila. Unauthorized copying,
 * redistribution, scraping, automated data extraction, and commercial use are prohibited.
 */
import { createHmac } from 'node:crypto'
import { isIP } from 'node:net'
import { normalizeUsername, usernameToEmail } from '../shared/account.js'
import { LOGIN_POLICY } from '../shared/loginPolicy.js'

/**
 * Server side of sign-in protection. Counters live in Postgres (supabase/migrations/
 * 20261223090000_login_protection.sql), reached only with the server's secret key, and are
 * keyed by HMACs so the database never holds an IP address or a username.
 */
export interface GuardConfig {
  url: string
  publishableKey: string
  secretKey: string
  hashSecret: string
}

export function guardConfig(env: NodeJS.ProcessEnv = process.env): GuardConfig | null {
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL)?.replace(/\/$/, '')
  const publishableKey = env.SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY
  const secretKey = env.SUPABASE_SECRET_KEY
  const hashSecret = env.AUTH_GUARD_SECRET
  if (!url || !publishableKey || !secretKey || !hashSecret || hashSecret.length < 32) return null
  return { url, publishableKey, secretKey, hashSecret }
}

/**
 * The client address, only from headers the platform itself sets. On Vercel the edge overwrites
 * x-real-ip and x-forwarded-for with the connecting address, so a client can't choose its own.
 * Anywhere else (local runs, tests) the headers are ignored and every request shares one identity.
 * IPv6 addresses are reduced to their /64 network, which one household or device usually owns.
 */
export function clientAddress(request: Request, env: NodeJS.ProcessEnv = process.env): string {
  if (env.VERCEL !== '1') return 'local'
  const raw = (request.headers.get('x-real-ip') || request.headers.get('x-forwarded-for')?.split(',')[0] || '').trim()
  const kind = isIP(raw)
  if (kind === 4) return raw
  if (kind === 6) {
    const [head] = raw.split('%')
    const groups = expandIpv6(head)
    return groups ? groups.slice(0, 4).join(':') + '::/64' : 'unknown'
  }
  return 'unknown'
}

function expandIpv6(address: string): string[] | null {
  if (address.includes('.')) return null // IPv4-mapped forms are rare at the edge; treat as one network
  const [left, right = ''] = address.split('::')
  const a = left ? left.split(':') : []
  const b = right ? right.split(':') : []
  const fill = address.includes('::') ? 8 - a.length - b.length : 0
  const groups = [...a, ...Array(fill).fill('0'), ...b]
  return groups.length === 8 ? groups.map((g) => g.toLowerCase().padStart(4, '0')) : null
}

export interface GuardKeys {
  pair: string
  client: string
  account: string
}

/** HMAC-SHA256 keys for one client and username. Without AUTH_GUARD_SECRET they can't be reversed or forged. */
export function guardKeys(config: GuardConfig, address: string, username: string): GuardKeys {
  const mac = (text: string) => createHmac('sha256', config.hashSecret).update(text).digest('hex')
  const account = normalizeUsername(username)
  return { pair: mac(`pair\n${address}\n${account}`), client: mac(`client\n${address}`), account: mac(`account\n${account}`) }
}

export class GuardUnavailable extends Error {}

async function rpc<T>(config: GuardConfig, name: string, args: Record<string, unknown>): Promise<T> {
  const headers: Record<string, string> = { apikey: config.secretKey, 'content-type': 'application/json' }
  // Legacy service-role keys are JWTs and also go in Authorization; new sb_secret_ keys don't.
  if (config.secretKey.startsWith('eyJ')) headers.authorization = `Bearer ${config.secretKey}`
  const res = await fetch(`${config.url}/rest/v1/rpc/${name}`, { method: 'POST', headers, body: JSON.stringify(args), signal: AbortSignal.timeout(8000) }).catch(() => null)
  if (!res?.ok) throw new GuardUnavailable(`${name} failed${res ? ` (${res.status})` : ''}`)
  return (await res.json()) as T
}

export type BeginResult =
  | { allowed: false; retryAt: string; serverNow: string; scope?: 'account' }
  | { allowed: true; attempt: string; failures: number; remaining: number; retryAt: string | null; serverNow: string }

export const beginAttempt = (config: GuardConfig, k: GuardKeys) =>
  rpc<BeginResult>(config, 'auth_guard_begin', { p_pair: k.pair, p_client: k.client, p_account: k.account, p_policy: LOGIN_POLICY })

export const finishAttempt = (config: GuardConfig, k: GuardKeys, attempt: string, outcome: 'success' | 'failure' | 'error') =>
  rpc<{ serverNow: string }>(config, 'auth_guard_finish', { p_pair: k.pair, p_client: k.client, p_account: k.account, p_attempt: attempt, p_outcome: outcome, p_policy: LOGIN_POLICY })

export const attemptStatus = (config: GuardConfig, k: GuardKeys) =>
  rpc<{ retryAt: string | null; serverNow: string }>(config, 'auth_guard_status', { p_pair: k.pair, p_client: k.client, p_policy: LOGIN_POLICY })

export type Verification =
  | { result: 'success'; session: { access_token: string; refresh_token: string } }
  | { result: 'invalid' }
  | { result: 'error' }

/**
 * Checks the password with Supabase Auth. Only a definite "wrong credentials" answer counts as a
 * failure; rate limits, outages and timeouts are service errors that give the attempt back.
 */
export function verifyPassword(config: GuardConfig, username: string, password: string): Promise<Verification> {
  return passwordGrant(config, usernameToEmail(username), password)
}

/** The same check for an account signed in by email (Admin Console). */
export async function passwordGrant(config: GuardConfig, email: string, password: string): Promise<Verification> {
  const res = await fetch(`${config.url}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: config.publishableKey, 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null)
  if (!res) return { result: 'error' }
  if (res.ok) {
    const body = (await res.json().catch(() => null)) as { access_token?: string; refresh_token?: string } | null
    return body?.access_token && body.refresh_token
      ? { result: 'success', session: { access_token: body.access_token, refresh_token: body.refresh_token } }
      : { result: 'error' }
  }
  if (res.status === 400 || res.status === 401) {
    const body = (await res.json().catch(() => ({}))) as { error_code?: string; code?: string; error?: string }
    const code = body.error_code ?? body.code ?? body.error
    if (code === 'invalid_credentials' || code === 'invalid_grant') return { result: 'invalid' }
  }
  return { result: 'error' }
}
