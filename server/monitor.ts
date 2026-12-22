/*
 * ECCM Workspace
 * Copyright (c) 2026. All rights reserved.
 * Proprietary software intended for authorized internal use by ECC Manila. Unauthorized copying,
 * redistribution, scraping, automated data extraction, and commercial use are prohibited.
 */
import { createHmac, randomUUID } from 'node:crypto'
import { clientAddress } from './loginGuard.js'

/**
 * Monitoring for the Admin Console: security observations, synchronization outcomes and health
 * checks, written with the server's secret key through the monitor_ and security_ database
 * functions. Every call is bounded by a short timeout and never fails the request it observes.
 * Nothing secret is recorded: no passwords, tokens, cookies, request bodies or query values.
 */
interface MonitorConfig {
  url: string
  secretKey: string
  hashSecret: string
}
function config(env: NodeJS.ProcessEnv = process.env): MonitorConfig | null {
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL)?.replace(/\/$/, '')
  const secretKey = env.SUPABASE_SECRET_KEY
  const hashSecret = env.AUTH_GUARD_SECRET
  return url && secretKey && hashSecret && hashSecret.length >= 32 ? { url, secretKey, hashSecret } : null
}

async function rpc(c: MonitorConfig, name: string, args: object, timeout = 1500): Promise<unknown> {
  const headers: Record<string, string> = { apikey: c.secretKey, 'content-type': 'application/json' }
  if (c.secretKey.startsWith('eyJ')) headers.authorization = `Bearer ${c.secretKey}`
  const res = await fetch(`${c.url}/rest/v1/rpc/${name}`, { method: 'POST', headers, body: JSON.stringify(args), signal: AbortSignal.timeout(timeout) }).catch(() => null)
  if (!res?.ok) return null
  return res.json().catch(() => null)
}

/** The client as the platform sees it: a keyed hash (same as the sign-in guard's) and a masked address. */
export function clientIdentity(request: Request, env: NodeJS.ProcessEnv = process.env) {
  const c = config(env)
  const address = clientAddress(request, env)
  const key = c ? createHmac('sha256', c.hashSecret).update(`client\n${address}`).digest('hex') : null
  const v4 = /^(\d+)\.(\d+)\.(\d+)\.\d+$/.exec(address)
  const mask = v4 ? `${v4[1]}.${v4[2]}.${v4[3]}.x` : address.includes(':') ? address.split(':').slice(0, 3).join(':') + '::/48' : address
  return { key, mask }
}

/** Path without query values (only the "action" name is kept), and never a token-like segment. */
export function sanitizePath(rawUrl: string): string {
  const url = new URL(rawUrl, 'https://x')
  const action = url.searchParams.get('action')
  const path = url.pathname.split('/').map((s) => (/^[\w.-]{24,}$/.test(s) ? ':id' : s)).join('/')
  return (path + (action && /^[a-z-]{1,30}$/.test(action) ? `?action=${action}` : '')).slice(0, 120)
}
const agent = (request: Request) => (request.headers.get('user-agent') ?? '').replace(/[^\x20-\x7e]/g, '').slice(0, 160) || null

export interface Observation {
  kind?: string
  category?: 'authentication' | 'authorization' | 'automated' | 'protection'
  severity?: 'info' | 'low' | 'medium' | 'high'
  status?: number
  reason?: string
  action?: 'allowed' | 'rate-limited' | 'blocked' | 'observed' | 'restricted'
  account?: string
  /** What the durable per-client counters should count. */
  signal: 'request' | 'unauthorized' | 'limited' | 'admin_denied' | 'none'
}

/**
 * Records an observation and returns whether an administrator has temporarily restricted this
 * client. Detection rules only observe; restrictions are applied by administrators.
 */
export async function securityObserve(request: Request, o: Observation, env: NodeJS.ProcessEnv = process.env): Promise<{ restricted: boolean; until?: string }> {
  const c = config(env)
  const id = clientIdentity(request, env)
  if (!c || !id.key) return { restricted: false }
  const out = (await rpc(c, 'security_observe', {
    p: {
      client: id.key, mask: id.mask, kind: o.kind, category: o.category ?? 'authorization', severity: o.severity ?? 'info',
      path: sanitizePath(request.url), method: request.method, status: o.status, ua: agent(request), account: o.account,
      reason: o.reason, action: o.action ?? 'allowed', signal: o.signal,
    },
  })) as { restricted?: boolean; until?: string } | null
  return { restricted: !!out?.restricted, until: out?.until }
}

export async function recordSync(op: { operation: string; source: string; destination: string }, ok: boolean, durationMs: number, detail?: string | null, env: NodeJS.ProcessEnv = process.env) {
  const c = config(env)
  if (!c) return
  await rpc(c, 'monitor_record_sync', {
    p_operation: op.operation, p_source: op.source, p_destination: op.destination, p_status: ok ? 'succeeded' : 'failed',
    p_duration: Math.round(durationMs), p_detail: detail ? detail.slice(0, 300) : null, p_correlation: randomUUID(),
  })
}

export async function recordHealth(integration: string, status: string, latency: number | null, detail: string | null, trigger: 'manual' | 'application', env: NodeJS.ProcessEnv = process.env) {
  const c = config(env)
  if (!c) return
  await rpc(c, 'monitor_record_health', { p_integration: integration, p_status: status, p_latency: latency, p_detail: detail ? detail.slice(0, 300) : null, p_trigger: trigger })
}

/**
 * Wraps a handler so its outcome is recorded as a synchronization event: 2xx succeeded, 5xx or
 * 502 failed; sign-in, permission and input errors (4xx) are not synchronization outcomes.
 */
export function tracked<A extends unknown[]>(op: { operation: string; source: string; destination: string }, handler: (request: Request, ...rest: A) => Promise<Response>) {
  return async (request: Request, ...rest: A): Promise<Response> => {
    const start = performance.now()
    const res = await handler(request, ...rest)
    if (res.status < 400 || res.status >= 500) {
      let detail: string | null = null
      if (res.status >= 500) detail = ((await res.clone().json().catch(() => ({}))) as { error?: string }).error ?? `HTTP ${res.status}`
      await recordSync(op, res.status < 400, performance.now() - start, detail)
    }
    return res
  }
}
