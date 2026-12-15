import { createHmac, timingSafeEqual } from 'node:crypto'

/**
 * Authorizes a request by its Bearer token: an HS256 JWT signed with AUTH_JWT_SECRET
 * (Supabase's project JWT secret once Supabase Auth is set up), optionally restricted to
 * the emails in AUTH_ALLOWED_EMAILS. With no secret configured, every request is refused.
 */
export type AuthResult = { ok: true; email: string | null } | { ok: false; status: 401 | 403 | 503; error: string }

const b64url = (input: string) => Buffer.from(input, 'base64url')

export function authorize(request: Request, env: NodeJS.ProcessEnv = process.env, now = Date.now()): AuthResult {
  const secret = env.AUTH_JWT_SECRET
  if (!secret) return { ok: false, status: 503, error: 'Sign-in is not configured on this server yet.' }

  const token = /^Bearer (.+)$/.exec(request.headers.get('authorization') ?? '')?.[1]
  if (!token) return { ok: false, status: 401, error: 'Sign in to continue.' }

  const [header, payload, signature] = token.split('.')
  if (!header || !payload || !signature) return { ok: false, status: 401, error: 'Invalid session.' }

  try {
    const alg = JSON.parse(b64url(header).toString()).alg
    if (alg !== 'HS256') return { ok: false, status: 401, error: 'Invalid session.' }
    const expected = createHmac('sha256', secret).update(`${header}.${payload}`).digest()
    const given = b64url(signature)
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
      return { ok: false, status: 401, error: 'Invalid session.' }
    }
    const claims = JSON.parse(b64url(payload).toString()) as { exp?: number; email?: string }
    if (typeof claims.exp !== 'number' || claims.exp * 1000 < now) {
      return { ok: false, status: 401, error: 'Session expired. Sign in again.' }
    }
    const allowed = (env.AUTH_ALLOWED_EMAILS ?? '')
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean)
    const email = claims.email?.toLowerCase() ?? null
    if (allowed.length > 0 && (!email || !allowed.includes(email))) {
      return { ok: false, status: 403, error: 'This account is not allowed to update the SongList.' }
    }
    return { ok: true, email }
  } catch {
    return { ok: false, status: 401, error: 'Invalid session.' }
  }
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  })
}
