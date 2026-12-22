import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { LOGIN_MESSAGES } from '../shared/loginPolicy.js'
import { resetHistoryCacheForTests } from '../server/adminAuth.js'
import { GET, POST } from './admin.js'
import { POST as WORKSPACE_LOGIN } from './login.js'

// The brute-force SQL runs in an in-process Postgres; Supabase Auth, the administrator check and
// Google Sheets are faked. No credentials here are real.
const MIGRATION = readFileSync(new URL('../supabase/migrations/20261223090000_login_protection.sql', import.meta.url), 'utf8')
const SECRET = 'sb_secret_test'
const USERS: Record<string, { password: string; token: string; id: string; admin: boolean }> = {
  'admin@example.org': { password: 'admin-pass-1234', token: 'tok-admin', id: 'u-admin', admin: true },
  'eccmplanning@eccm-liturgy.invalid': { password: 'team-pass-1234', token: 'tok-planning', id: 'u-planning', admin: false },
}
let db: PGlite
let revoked: string[] = []
let sheetStatus = 200
let sheetReads = 0
let n = 0

const sheetGrid = {
  sheets: [{ data: [{ rowData: [
    { values: [{ formattedValue: '' }, { formattedValue: '3' }, {}, { formattedValue: '' }, { formattedValue: 'Cancelled' }] },
    { values: [{}, { formattedValue: 'Details' }, { formattedValue: 'Link' }, { formattedValue: 'Dec 20', effectiveValue: { numberValue: 46376 } }, { formattedValue: 'Dec 27', effectiveValue: { numberValue: 46383 } }] },
    ...[3, 4, 5, 6, 7].map(() => ({ values: [{}, { formattedValue: '' }] })),
    { values: [{}, { formattedValue: 'Service Leader' }, {}, { formattedValue: 'Ann' }, { formattedValue: 'Ben' }] },
    { values: [{}, { formattedValue: 'Scripture/Creed Reader' }, {}, { formattedValue: 'Cy' }, { formattedValue: '' }] },
  ] }] }],
}

async function fake(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = String(input)
  const headers = new Headers(init?.headers)
  const bearer = headers.get('authorization')?.replace('Bearer ', '')
  if (url.startsWith('https://sb.test/rest/v1/rpc/auth_guard_')) {
    if (headers.get('apikey') !== SECRET) return new Response('{}', { status: 401 })
    const name = url.split('/').pop()!
    const args = JSON.parse(String(init?.body))
    const keys = Object.keys(args)
    const cast = (k: string) => (k === 'p_policy' ? 'jsonb' : k === 'p_attempt' ? 'uuid' : 'text')
    const res = await db.query<{ r: unknown }>(`select public.${name}(${keys.map((k, i) => `${k} => $${i + 1}::${cast(k)}`).join(', ')}) as r`, keys.map((k) => (k === 'p_policy' ? JSON.stringify(args[k]) : args[k])))
    return Response.json(res.rows[0].r)
  }
  if (url === 'https://sb.test/rest/v1/rpc/is_workspace_admin') {
    const u = Object.values(USERS).find((x) => x.token === bearer)
    return u ? Response.json(u.admin) : new Response('{}', { status: 401 })
  }
  if (url === 'https://sb.test/auth/v1/user') {
    const u = Object.values(USERS).find((x) => x.token === bearer && !revoked.includes(x.token))
    return u ? Response.json({ id: u.id }) : new Response('{}', { status: 401 })
  }
  if (url.startsWith('https://sb.test/auth/v1/logout')) {
    revoked.push(bearer!)
    return new Response(null, { status: 204 })
  }
  if (url === 'https://sb.test/auth/v1/token?grant_type=password') {
    const { email, password } = JSON.parse(String(init?.body))
    const u = USERS[email]
    return u && u.password === password
      ? Response.json({ access_token: u.token, refresh_token: 'r-' + u.token })
      : Response.json({ error_code: 'invalid_credentials' }, { status: 400 })
  }
  if (url.startsWith('https://sts.googleapis.com/')) return Response.json({ access_token: 'fed' })
  if (url.includes(':generateAccessToken')) return Response.json({ accessToken: 'g-token', expireTime: new Date(Date.now() + 3600_000).toISOString() })
  if (url.startsWith('https://sheets.googleapis.com/v4/spreadsheets/sheet-id')) {
    if (headers.get('authorization') !== 'Bearer g-token') return new Response('{}', { status: 401 })
    sheetReads++
    if (sheetStatus !== 200) return new Response('{}', { status: sheetStatus })
    if (url.includes('includeGridData')) return Response.json(sheetGrid)
    return Response.json({ properties: { title: 'December-January Schedule' }, sheets: [{ properties: { sheetId: 1894640268, title: 'Revised' } }] })
  }
  return new Response('not found', { status: 404 })
}

const login = (email: string, password: string, ip = '203.0.113.9') =>
  POST(new Request('https://app.example/api/admin?action=login', { method: 'POST', headers: { 'x-real-ip': ip, 'x-forwarded-for': `198.51.100.${++n % 250}` }, body: JSON.stringify({ email, password }) }))
const history = (token: string | null, fresh = false) =>
  GET(new Request(`https://app.example/api/admin?action=history${fresh ? '&fresh=1' : ''}`, { headers: { 'x-forwarded-for': `198.51.101.${++n % 250}`, ...(token ? { authorization: `Bearer ${token}` } : {}) } }))
const body = (r: Response) => r.clone().json()

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`create role anon nologin; create role authenticated nologin; create role service_role nologin;`)
  await db.exec(MIGRATION)
}, 60_000)
afterAll(() => db.close())
beforeEach(async () => {
  await db.exec('truncate auth_guard.throttles, auth_guard.known_clients, auth_guard.events')
  revoked = []
  sheetStatus = 200
  sheetReads = 0
  resetHistoryCacheForTests()
  vi.unstubAllEnvs()
  for (const [k, v] of Object.entries({
    VERCEL: '1', VITE_SUPABASE_URL: 'https://sb.test', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test', SUPABASE_SECRET_KEY: SECRET,
    AUTH_GUARD_SECRET: 'y'.repeat(48), AUTH_ALLOWED_EMAILS: 'eccmplanning@eccm-liturgy.invalid', MINISTRY_SCHEDULE_SPREADSHEET_ID: 'sheet-id',
    GCP_PROJECT_NUMBER: '1', GCP_WORKLOAD_IDENTITY_POOL_ID: 'p', GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID: 'v', GCP_SERVICE_ACCOUNT_EMAIL: 'sa@x', VERCEL_OIDC_TOKEN: 'oidc',
  })) vi.stubEnv(k, v)
  vi.stubGlobal('fetch', vi.fn(fake))
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

describe('administrator sign-in', () => {
  it('signs in an administrator and returns only session tokens', async () => {
    const res = await login(' Admin@Example.org ', 'admin-pass-1234')
    expect(res.status).toBe(200)
    expect(await body(res)).toEqual({ ok: true, session: { access_token: 'tok-admin', refresh_token: 'r-tok-admin' } })
  })

  it('refuses the shared workspace account even with its correct password, and revokes that session', async () => {
    const res = await login('eccmplanning@eccm-liturgy.invalid', 'team-pass-1234')
    expect(res.status).toBe(401)
    expect(await body(res)).toMatchObject({ code: 'invalid', error: LOGIN_MESSAGES.invalid })
    expect(revoked).toEqual(['tok-planning'])
  })

  it('answers unknown accounts and wrong passwords the same way', async () => {
    expect(await body(await login('nobody@example.org', 'x', '203.0.113.20'))).toEqual(await body(await login('admin@example.org', 'x', '203.0.113.21')))
  })

  it('starts a cooldown after three failures, kept separate from the workspace sign-in', async () => {
    for (const expected of [401, 401, 429]) expect((await login('admin@example.org', 'wrong')).status).toBe(expected)
    expect((await login('admin@example.org', 'admin-pass-1234')).status).toBe(429)
    const workspace = await WORKSPACE_LOGIN(new Request('https://app.example/api/login', { method: 'POST', headers: { 'x-real-ip': '203.0.113.9' }, body: JSON.stringify({ username: 'eccmplanning', password: 'team-pass-1234' }) }))
    expect(workspace.status).toBe(200)
  })
})

describe('GET /api/admin?action=history', () => {
  it('refuses anyone without an administrator session', async () => {
    expect((await history(null)).status).toBe(401)
    expect((await history('tok-planning')).status).toBe(403)
    expect(sheetReads).toBe(0)
  })

  it('reads the Revised worksheet for an administrator, then serves it from cache until a refresh', async () => {
    const res = await history('tok-admin')
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    const data = await body(res)
    expect(data.services).toEqual([
      { date: '2026-12-20', column: 'D', cancelled: false, cells: { service_leader: 'Ann', scripture_reader: 'Cy' } },
      { date: '2026-12-27', column: 'E', cancelled: true, cells: { service_leader: 'Ben', scripture_reader: null } },
    ])
    expect(data.source).toMatchObject({ worksheet: 'Revised', sheetId: 1894640268 })
    expect(data.cached).toBe(false)
    const reads = sheetReads
    expect((await body(await history('tok-admin'))).cached).toBe(true)
    expect(sheetReads).toBe(reads)
    expect((await body(await history('tok-admin', true))).cached).toBe(false)
  })

  it('reports the real problem when the sheet cannot be opened', async () => {
    sheetStatus = 403
    const res = await history('tok-admin', true)
    expect(res.status).toBe(502)
    expect((await body(res)).error).toMatch(/can't be opened by the app \(Google answered 403\)/)
  })
})
