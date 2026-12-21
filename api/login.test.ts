import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { cooldownSeconds, formatCountdown, LOGIN_MESSAGES, LOGIN_POLICY } from '../shared/loginPolicy.js'
import { clientAddress } from '../server/loginGuard.js'
import { GET, POST } from './login.js'

// The real migration runs in an in-process Postgres; the endpoint's database and Supabase Auth
// calls are routed to it, so these tests exercise the SQL that production runs.
const MIGRATION = readFileSync(new URL('../supabase/migrations/20261223090000_login_protection.sql', import.meta.url), 'utf8')
const SECRET_KEY = 'sb_secret_test'
const PASSWORD = 'correct horse battery staple'
let db: PGlite
let authDown = false
let authCalls = 0
const passwordsSeenByDb: string[] = []

async function rpc(name: string, args: Record<string, unknown>) {
  const cast = (k: string) => (k === 'p_policy' ? 'jsonb' : k === 'p_attempt' ? 'uuid' : 'text')
  const keys = Object.keys(args)
  const sql = `select public.${name}(${keys.map((k, i) => `${k} => $${i + 1}::${cast(k)}`).join(', ')}) as r`
  const values = keys.map((k) => (k === 'p_policy' ? JSON.stringify(args[k]) : args[k]))
  passwordsSeenByDb.push(JSON.stringify(values))
  await db.exec('set role service_role')
  try {
    return (await db.query<{ r: unknown }>(sql, values)).rows[0].r
  } finally {
    await db.exec('reset role')
  }
}

async function fake(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = String(input)
  const headers = new Headers(init?.headers)
  if (url.startsWith('https://sb.test/rest/v1/rpc/')) {
    if (headers.get('apikey') !== SECRET_KEY) return new Response('{}', { status: 401 })
    return Response.json(await rpc(url.split('/').pop()!, JSON.parse(String(init?.body))))
  }
  if (url === 'https://sb.test/auth/v1/token?grant_type=password') {
    authCalls++
    if (authDown) return new Response('{"message":"upstream"}', { status: 503 })
    const { email, password } = JSON.parse(String(init?.body))
    return email === 'eccmplanning@eccm-liturgy.invalid' && password === PASSWORD
      ? Response.json({ access_token: 'access', refresh_token: 'refresh', user: { email } })
      : Response.json({ code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' }, { status: 400 })
  }
  return new Response('not found', { status: 404 })
}

let n = 0
const login = (password: string, ip = '203.0.113.7', username = 'eccmplanning', extra: Record<string, string> = {}) =>
  POST(new Request('https://app.example/api/login', {
    method: 'POST',
    // A unique x-forwarded-for per call keeps the per-instance burst cap out of the way; on Vercel
    // the identity comes from x-real-ip, which the edge sets.
    headers: { 'content-type': 'application/json', 'x-real-ip': ip, 'x-forwarded-for': `198.51.100.${++n % 250}`, ...extra },
    body: JSON.stringify({ username, password }),
  }))
const status = (ip = '203.0.113.7', username = 'eccmplanning') =>
  GET(new Request(`https://app.example/api/login?u=${encodeURIComponent(username)}`, { headers: { 'x-real-ip': ip, 'x-forwarded-for': `198.51.100.${++n % 250}` } }))
const body = async (res: Response) => res.clone().json()
/** Simulated time: move every cooldown into the past, as if it had run out. */
const expireCooldowns = () => db.exec(`update auth_guard.throttles set cooldown_until = clock_timestamp() - interval '1 second' where cooldown_until is not null`)
const remainingSeconds = async (res: Response) => {
  const b = await body(res)
  return Math.round((Date.parse(b.retryAt) - Date.parse(b.serverNow)) / 1000)
}

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`create role anon nologin; create role authenticated nologin; create role service_role nologin;`)
  await db.exec(MIGRATION)
}, 60_000)
afterAll(() => db.close())
beforeEach(async () => {
  await db.exec('truncate auth_guard.throttles, auth_guard.known_clients, auth_guard.events')
  authDown = false
  authCalls = 0
  passwordsSeenByDb.length = 0
  vi.unstubAllEnvs()
  vi.stubEnv('VERCEL', '1')
  vi.stubEnv('VITE_SUPABASE_URL', 'https://sb.test')
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test')
  vi.stubEnv('SUPABASE_SECRET_KEY', SECRET_KEY)
  vi.stubEnv('AUTH_GUARD_SECRET', 'x'.repeat(48))
  vi.stubGlobal('fetch', vi.fn(fake))
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('policy', () => {
  it('follows the cooldown table and caps it at one hour', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 25].map((f) => cooldownSeconds(f))).toEqual([0, 0, 30, 60, 120, 240, 480, 960, 1920, 3600, 3600])
  })
  it('formats the countdown', () => {
    expect([29, 942, 3600, 0.2].map(formatCountdown)).toEqual(['00:29', '15:42', '01:00:00', '00:01'])
  })
})

describe('POST /api/login', () => {
  it('signs in on the first attempt and returns only the session tokens', async () => {
    const res = await login(PASSWORD)
    expect(res.status).toBe(200)
    expect(await body(res)).toEqual({ ok: true, session: { access_token: 'access', refresh_token: 'refresh' } })
    expect(res.headers.get('cache-control')).toBe('no-store')
  })

  it('warns on the second failure and starts a 30-second cooldown on the third', async () => {
    const first = await login('wrong')
    expect(first.status).toBe(401)
    expect(await body(first)).toMatchObject({ code: 'invalid', error: LOGIN_MESSAGES.invalid, remaining: 2 })
    const second = await login('wrong')
    expect(await body(second)).toMatchObject({ code: 'invalid', error: LOGIN_MESSAGES.lastTry, remaining: 1 })
    const third = await login('wrong')
    expect(third.status).toBe(429)
    expect(await body(third)).toMatchObject({ code: 'cooldown', error: LOGIN_MESSAGES.cooldown })
    expect(await remainingSeconds(third)).toBe(30)
    expect(third.headers.get('retry-after')).toBe('30')
  })

  it('refuses attempts during a cooldown without checking the password or extending it', async () => {
    for (let i = 0; i < 3; i++) await login('wrong')
    const callsBefore = authCalls
    const first = await body(await login('wrong'))
    const again = await body(await login(PASSWORD)) // even the right password waits
    expect(authCalls).toBe(callsBefore)
    expect(again.retryAt).toBe(first.retryAt)
    const { rows } = await db.query<{ failures: number }>(`select failures from auth_guard.throttles where scope = 'pair'`)
    expect(rows[0].failures).toBe(3)
  })

  it('doubles the cooldown after each failure once the previous one ends, up to an hour', async () => {
    for (let i = 0; i < 3; i++) await login('wrong')
    const seen = []
    for (let i = 0; i < 9; i++) {
      await expireCooldowns()
      seen.push(await remainingSeconds(await login('wrong')))
    }
    expect(seen).toEqual([60, 120, 240, 480, 960, 1920, 3600, 3600, 3600])
  })

  it('lets the next attempt through when a cooldown ends, and a success resets the count', async () => {
    for (let i = 0; i < 3; i++) await login('wrong')
    await expireCooldowns()
    expect((await login(PASSWORD)).status).toBe(200)
    expect(await body(await login('wrong'))).toMatchObject({ code: 'invalid', remaining: 2 })
  })

  it('keeps the cooldown for a new browser, tab, cleared storage or a direct API call', async () => {
    for (let i = 0; i < 3; i++) await login('wrong')
    // Nothing identifies the browser: no cookie or token is involved, only the client address.
    const fresh = await POST(new Request('https://app.example/api/login', {
      method: 'POST', headers: { 'x-real-ip': '203.0.113.7' }, body: JSON.stringify({ username: ' EccmPlanning ', password: 'x' }),
    }))
    expect(fresh.status).toBe(429)
    const s = await body(await status())
    expect(s.cooldown).not.toBeNull()
    expect(Date.parse(s.cooldown.retryAt)).toBeGreaterThan(Date.parse(s.serverNow))
  })

  it('counts simultaneous attempts so only three reach the password check', async () => {
    const results = await Promise.all(Array.from({ length: 8 }, () => login('wrong')))
    expect(authCalls).toBe(3)
    expect(results.filter((r) => r.status === 429)).toHaveLength(6)
  })

  it('does not count outages or service errors, and fails closed when the limiter is down', async () => {
    authDown = true
    for (let i = 0; i < 5; i++) expect((await login('wrong')).status).toBe(503)
    authDown = false
    expect(await body(await login('wrong'))).toMatchObject({ remaining: 2 })
    vi.stubEnv('SUPABASE_SECRET_KEY', 'wrong-key')
    const callsBefore = authCalls
    expect((await login(PASSWORD)).status).toBe(503)
    expect(authCalls).toBe(callsBefore)
  })

  it('forgets failures after a day without another one', async () => {
    for (let i = 0; i < 2; i++) await login('wrong')
    await db.exec(`update auth_guard.throttles set last_failed_at = clock_timestamp() - interval '25 hours'`)
    expect(await body(await login('wrong'))).toMatchObject({ remaining: 2 })
  })

  it('answers an unknown username exactly like a wrong password', async () => {
    const unknown = await body(await login('wrong', '203.0.113.20', 'nobody'))
    const wrong = await body(await login('wrong', '203.0.113.21'))
    expect(unknown).toEqual(wrong)
  })

  it('limits one client rotating usernames', async () => {
    const statuses = []
    for (let i = 0; i < 11; i++) statuses.push((await login('wrong', '203.0.113.30', `user${i}`)).status)
    expect(statuses.slice(0, 9).every((s) => s === 401)).toBe(true)
    expect(statuses[9]).toBe(429) // the tenth failure from this client starts its own cooldown
    expect(statuses[10]).toBe(429)
  })

  it('brakes distributed guessing without locking out clients that signed in before', async () => {
    expect((await login(PASSWORD, '192.0.2.200')).status).toBe(200) // a ministry member's device
    for (let i = 0; i < LOGIN_POLICY.accountLimit; i++) await login('wrong', `10.0.${Math.floor(i / 200)}.${i % 200}`)
    const stranger = await login('wrong', '10.9.9.9')
    expect(stranger.status).toBe(429)
    expect(await remainingSeconds(stranger)).toBe(LOGIN_POLICY.accountRetrySeconds)
    expect((await login(PASSWORD, '192.0.2.200')).status).toBe(200) // the member still gets in
  })

  it('locks one client out without affecting another client or existing sessions', async () => {
    for (let i = 0; i < 3; i++) await login('wrong', '203.0.113.40')
    expect((await login(PASSWORD, '203.0.113.41')).status).toBe(200)
    const { rows } = await db.query(`select 1 from auth_guard.throttles where scope = 'pair'`)
    expect(rows).toHaveLength(1) // nothing here touches Supabase sessions
  })

  it('identifies clients only by the address the platform sets', async () => {
    vi.stubEnv('VERCEL', '')
    for (let i = 0; i < 3; i++) await login('wrong', `203.0.113.${50 + i}`, 'eccmplanning', { 'x-forwarded-for': `1.2.3.${i}` })
    expect((await login('wrong', '203.0.113.99')).status).toBe(429) // spoofed headers are ignored off Vercel
    const req = (h: Record<string, string>) => new Request('https://x', { headers: h })
    expect(clientAddress(req({ 'x-real-ip': '2001:db8:1:2:3:4:5:6' }), { VERCEL: '1' })).toBe('2001:0db8:0001:0002::/64')
    expect(clientAddress(req({ 'x-real-ip': '2001:db8:1:2::9' }), { VERCEL: '1' })).toBe('2001:0db8:0001:0002::/64')
    expect(clientAddress(req({ 'x-real-ip': 'not-an-ip' }), { VERCEL: '1' })).toBe('unknown')
  })

  it('never stores the password, username or address', async () => {
    await login('hunter2-secret', '203.0.113.60', 'SomeUser')
    const dump = JSON.stringify((await db.query(`select * from auth_guard.throttles`)).rows) + JSON.stringify((await db.query(`select * from auth_guard.events`)).rows)
    for (const secret of ['hunter2-secret', 'someuser', 'SomeUser', '203.0.113.60']) {
      expect(dump).not.toContain(secret)
      expect(passwordsSeenByDb.join()).not.toContain(secret)
    }
  })

  it('rejects malformed requests without counting them', async () => {
    const res = await POST(new Request('https://app.example/api/login', { method: 'POST', headers: { 'x-real-ip': '203.0.113.70' }, body: '{"username":"x"}' }))
    expect(res.status).toBe(400)
    expect((await db.query(`select 1 from auth_guard.throttles`)).rows).toHaveLength(0)
  })
})

describe('database protection', () => {
  it('denies anonymous and signed-in roles any access to the records or functions', async () => {
    const key = 'a'.repeat(64)
    for (const role of ['anon', 'authenticated']) {
      await db.exec(`set role ${role}`)
      for (const sql of [
        'select * from auth_guard.throttles',
        `update auth_guard.throttles set failures = 0`,
        `delete from auth_guard.events`,
        `select public.auth_guard_begin('${key}', '${key}', '${key}', '{}'::jsonb)`,
        `select public.auth_guard_finish('${key}', '${key}', '${key}', gen_random_uuid(), 'success', '{}'::jsonb)`,
        `select public.auth_guard_status('${key}', '${key}', '{}'::jsonb)`,
      ]) await expect(db.query(sql), `${role}: ${sql}`).rejects.toThrow(/permission denied/)
      await db.exec('reset role')
    }
  })

  it('refuses keys that are not server-made hashes', async () => {
    await db.exec('set role service_role')
    await expect(db.query(`select public.auth_guard_begin('1.2.3.4', 'x', 'y', '{}'::jsonb)`)).rejects.toThrow(/invalid key/)
    await db.exec('reset role')
  })
})
