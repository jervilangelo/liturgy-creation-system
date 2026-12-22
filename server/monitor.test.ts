import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { authorize } from './auth.js'
import { clientIdentity, sanitizePath, tracked } from './monitor.js'

const calls: { name: string; body: Record<string, unknown> }[] = []
let restricted = false
let monitorDown = false

beforeEach(() => {
  calls.length = 0
  restricted = false
  monitorDown = false
  for (const [k, v] of Object.entries({ VERCEL: '1', VITE_SUPABASE_URL: 'https://sb.test', VITE_SUPABASE_PUBLISHABLE_KEY: 'pk', SUPABASE_SECRET_KEY: 'sb_secret_x', AUTH_GUARD_SECRET: 'z'.repeat(48), AUTH_ALLOWED_EMAILS: 'eccmplanning@eccm-liturgy.invalid' })) vi.stubEnv(k, v)
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url.startsWith('https://sb.test/rest/v1/rpc/')) {
      if (monitorDown) throw new Error('down')
      calls.push({ name: url.split('/').pop()!, body: JSON.parse(String(init?.body)) })
      return Response.json(url.endsWith('security_observe') ? { restricted } : null)
    }
    if (url === 'https://sb.test/auth/v1/user') return new Headers(init?.headers).get('authorization') === 'Bearer good' ? Response.json({ email: 'eccmplanning@eccm-liturgy.invalid' }) : new Response('{}', { status: 401 })
    return new Response('{}', { status: 404 })
  }))
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})
const req = (token?: string, ip = '203.0.113.77') => new Request('https://app.example/api/songs?token=secret&action=history', { headers: { 'x-real-ip': ip, 'user-agent': 'Mozilla/5.0', ...(token ? { authorization: `Bearer ${token}` } : {}) } })

describe('monitoring', () => {
  it('keeps paths free of query values and token-like segments', () => {
    expect(sanitizePath('https://x/api/admin?action=history&u=someone@example.org')).toBe('/api/admin?action=history')
    expect(sanitizePath('https://x/api/chords?file=1AbCdEfGhIjKlMnOpQrStUvWxYz')).toBe('/api/chords')
    expect(sanitizePath('https://x/files/1AbCdEfGhIjKlMnOpQrStUvWxYz/view')).toBe('/files/:id/view')
  })
  it('masks the address and keys the client by a secret hash', () => {
    const id = clientIdentity(req())
    expect(id.mask).toBe('203.0.113.x')
    expect(id.key).toMatch(/^[0-9a-f]{64}$/)
    expect(clientIdentity(req(undefined, '203.0.113.99')).key).not.toBe(id.key)
  })
  it('counts protected requests and records unauthorized ones without any secret', async () => {
    expect(await authorize(req())).toMatchObject({ ok: false, status: 401 })
    expect(calls.map((c) => (c.body.p as { signal: string; kind?: string }).signal)).toEqual(['request', 'unauthorized'])
    const p = calls[1].body.p as Record<string, unknown>
    expect(p).toMatchObject({ kind: 'unauthorized-api', path: '/api/songs?action=history', status: 401, mask: '203.0.113.x' })
    expect(JSON.stringify(calls)).not.toMatch(/secret|token=|Bearer/)
  })
  it('refuses a client an administrator restricted, before checking its token', async () => {
    restricted = true
    expect(await authorize(req('good'))).toEqual({ ok: false, status: 403, error: 'Access from this network is temporarily restricted. Try again later.' })
  })
  it('never blocks a request when monitoring is down', async () => {
    monitorDown = true
    expect(await authorize(req('good'))).toMatchObject({ ok: true })
  })
  it('records synchronization outcomes, not sign-in or input errors', async () => {
    const op = { operation: 'Test', source: 'A', destination: 'B' }
    await tracked(op, async () => Response.json({ ok: true }))(req())
    await tracked(op, async () => Response.json({ error: 'Sheet locked' }, { status: 502 }))(req())
    await tracked(op, async () => Response.json({ error: 'Sign in' }, { status: 401 }))(req())
    const syncs = calls.filter((c) => c.name === 'monitor_record_sync').map((c) => [c.body.p_status, c.body.p_detail])
    expect(syncs).toEqual([['succeeded', null], ['failed', 'Sheet locked']])
  })
})

describe('workspace accounts created in the Admin Console', () => {
  const as = (email: string, member: boolean | 'error') => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url === 'https://sb.test/auth/v1/user') return Response.json({ email })
      if (url.endsWith('/rpc/is_planning_account')) return member === 'error' ? new Response('{}', { status: 500 }) : Response.json(member)
      if (url.startsWith('https://sb.test/rest/v1/rpc/')) return Response.json({ restricted: false })
      return new Response('{}', { status: 404 })
    }))
  }
  it('lets an active one use the workspace API', async () => {
    as('youth@eccm-liturgy.invalid', true)
    expect(await authorize(req('youth-active'))).toMatchObject({ ok: true, email: 'youth@eccm-liturgy.invalid' })
  })
  it('refuses a deactivated one, or any account when the check fails', async () => {
    as('youth@eccm-liturgy.invalid', false)
    expect(await authorize(req('youth-inactive'))).toMatchObject({ ok: false, status: 403 })
    as('other@eccm-liturgy.invalid', 'error')
    expect(await authorize(req('other-error'))).toMatchObject({ ok: false, status: 403 })
  })
})