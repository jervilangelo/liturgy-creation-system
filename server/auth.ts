/*
 * ECCM Workspace
 * Copyright (c) 2026. All rights reserved.
 * Proprietary software intended for authorized internal use by ECC Manila. Unauthorized copying,
 * redistribution, scraping, automated data extraction, and commercial use are prohibited.
 */import { createHash } from 'node:crypto'

/**
 * Authorizes a request by its Supabase session token. The token is checked with Supabase
 * Auth itself (works with any JWT signing key) and must belong to an allowed account —
 * the shared planning account. With Supabase or the allowlist unset, every request is refused.
 */
export type AuthResult = { ok: true; email: string } | { ok: false; status: 401 | 403 | 503; error: string }

const cache = new Map<string, { email: string; until: number }>()
const CACHE_MS = 60_000

export async function authorize(request: Request, env: NodeJS.ProcessEnv = process.env): Promise<AuthResult> {
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL
  const key = env.SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY
  const allowed = (env.AUTH_ALLOWED_EMAILS ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
  if (!url || !key || allowed.length === 0) {
    return { ok: false, status: 503, error: 'Sign-in is not configured on this server.' }
  }

  const token = /^Bearer (.+)$/.exec(request.headers.get('authorization') ?? '')?.[1]
  if (!token || token.length > 4096) return { ok: false, status: 401, error: 'Sign in to continue.' }

  const id = createHash('sha256').update(token).digest('hex')
  const hit = cache.get(id)
  let email = hit && hit.until > Date.now() ? hit.email : null
  if (!email) {
    const res = await fetch(`${url.replace(/\/$/, '')}/auth/v1/user`, {
      headers: { apikey: key, authorization: `Bearer ${token}` },
    }).catch(() => null)
    if (!res) return { ok: false, status: 503, error: 'Could not reach the sign-in service.' }
    if (!res.ok) return { ok: false, status: 401, error: 'Session expired. Sign in again.' }
    const user = (await res.json()) as { email?: string }
    email = user.email?.toLowerCase() ?? ''
    if (cache.size > 500) cache.clear()
    cache.set(id, { email, until: Date.now() + CACHE_MS })
  }
  if (!allowed.includes(email)) return { ok: false, status: 403, error: 'This account may not use the planning tools.' }
  return { ok: true, email }
}

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers },
  })
}
