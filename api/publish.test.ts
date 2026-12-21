import { createHash } from 'node:crypto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

// A fake Google Drive (two existing files) and a fake Supabase REST API. No real file is touched.
const WEBSITE = 'website-file-id-0001'
const DIGITAL = 'digital-file-id-0002'
const SESSION = `https://www.googleapis.com/upload/drive/v3/files/${WEBSITE}?uploadType=resumable&upload_id=s1`
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex')

type Row = Record<string, unknown>
let files: Record<string, Row>
let tables: Record<string, Row[]>
let calls: { method: string; url: string; body?: string }[]
let uploaded: Uint8Array | null

const matches = (row: Row, params: URLSearchParams) =>
  [...params].every(([k, v]) => {
    if (['select', 'limit', 'order'].includes(k)) return true
    const [op, value] = [v.slice(0, v.indexOf('.')), v.slice(v.indexOf('.') + 1)]
    const cell = String(row[k] ?? '')
    return op === 'eq' ? cell === value : op === 'gt' ? cell > value : op === 'lt' ? cell < value : true
  })

beforeEach(() => {
  vi.resetModules()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-21T02:00:00Z')) // Monday 10:00 in Manila
  for (const [k, v] of Object.entries({
    SUPABASE_URL: 'https://db.test',
    SUPABASE_PUBLISHABLE_KEY: 'test',
    AUTH_ALLOWED_EMAILS: 'planner@example.org',
    GOOGLE_DRIVE_CLIENT_ID: 'client',
    GOOGLE_DRIVE_CLIENT_SECRET: 'secret',
    GOOGLE_DRIVE_REFRESH_TOKEN: 'refresh',
    GOOGLE_DRIVE_WEBSITE_BULLETIN_FILE_ID: WEBSITE,
    GOOGLE_DRIVE_DIGITAL_BULLETIN_FILE_ID: DIGITAL,
  }))
    vi.stubEnv(k, v)
  const meta = (id: string, mimeType: string) => ({
    id,
    name: id === WEBSITE ? 'Bulletin.png' : 'Digital Bulletin.pdf',
    mimeType,
    modifiedTime: '2026-12-14T00:00:00Z',
    size: '100',
    headRevisionId: 'r1',
    sha256Checksum: 'old',
    permissionIds: ['anyoneWithLink', 'owner'],
    trashed: false,
    capabilities: { canEdit: true },
  })
  files = { [WEBSITE]: meta(WEBSITE, 'image/png'), [DIGITAL]: meta(DIGITAL, 'application/pdf') }
  tables = {
    liturgies: [{ service_date: '2026-12-27', version: 3, template_id: 'regular' }],
    liturgy_drafts: [{ service_date: '2026-12-27', status: 'finalized' }],
    bulletin_publications: [],
  }
  calls = []
  uploaded = null
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const url = new URL(String(input))
      const method = init.method ?? 'GET'
      calls.push({ method, url: String(input), body: typeof init.body === 'string' ? init.body : undefined })
      if (url.pathname === '/auth/v1/user') return Response.json({ email: 'planner@example.org' })
      if (url.hostname === 'oauth2.googleapis.com') return Response.json({ access_token: 'drive-token', expires_in: 3600 })
      if (url.hostname === 'db.test') {
        const table = url.pathname.split('/').pop()!
        const rows = tables[table]
        if (method === 'GET') return Response.json(rows.filter((r) => matches(r, url.searchParams)))
        if (method === 'POST') {
          const row = { id: '00000000-0000-4000-8000-00000000000' + (rows.length + 1), status: 'publishing', started_at: new Date().toISOString(), ...JSON.parse(String(init.body)) }
          if (rows.some((r) => r.destination === row.destination && r.status === 'publishing')) return Response.json({ code: '23505' }, { status: 409 })
          rows.push(row)
          return Response.json([row], { status: 201 })
        }
        if (method === 'PATCH') {
          for (const r of rows.filter((r) => matches(r, url.searchParams))) Object.assign(r, JSON.parse(String(init.body)))
          return new Response(null, { status: 204 })
        }
      }
      expect(new Headers(init.headers).get('authorization')).toBe('Bearer drive-token')
      const fileId = /\/files\/([-\w]+)/.exec(url.pathname)?.[1]
      if (url.pathname.startsWith('/drive/v3/files/') && method === 'GET') return Response.json(files[fileId!])
      if (url.pathname.startsWith('/upload/drive/v3/files/') && method === 'PATCH' && !url.searchParams.get('upload_id'))
        return new Response(null, { headers: { location: SESSION } })
      if (String(input) === SESSION && method === 'PUT') {
        uploaded = new Uint8Array(init.body as ArrayBuffer)
        Object.assign(files[WEBSITE], { sha256Checksum: sha(uploaded), size: String(uploaded.length), headRevisionId: 'r2', modifiedTime: '2026-12-21T02:00:05Z' })
        return Response.json(files[WEBSITE])
      }
      throw new Error(`Unexpected request ${method} ${url}`)
    }),
  )
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

const api = () => import('./publish.js')
const req = (init: RequestInit & { query?: string } = {}, signedIn = true) =>
  new Request('https://example.org/api/publish' + (init.query ?? ''), { ...init, headers: { ...(signedIn && { authorization: 'Bearer member' }), ...init.headers } })
const start = (over: Record<string, unknown> = {}) =>
  req({
    method: 'POST',
    body: JSON.stringify({
      destination: 'website',
      serviceDate: '2026-12-27',
      source: 'generated',
      bulletinType: 'Ordinary Sunday',
      liturgyVersion: 3,
      fileName: 'cover.png',
      size: PNG.length,
      sha256: sha(PNG),
      ...over,
    }),
  })
const chunk = (id: string, bytes = PNG) =>
  req({ method: 'PUT', headers: { 'x-publication': id, 'content-range': `bytes 0-${bytes.length - 1}/${bytes.length}` }, body: bytes })

it('refuses anyone but the planning account', async () => {
  const { GET, POST } = await api()
  expect((await GET(req({}, false))).status).toBe(401)
  expect((await POST(new Request('https://example.org/api/publish', { method: 'POST', body: '{}' }))).status).toBe(401)
  expect(calls.some((c) => c.url.includes('googleapis'))).toBe(false)
})

it('reports both files without changing them', async () => {
  const { GET } = await api()
  const body = await (await GET(req())).json()
  expect(body.website).toMatchObject({ ok: true, name: 'Bulletin.png', mimeType: 'image/png', url: `https://drive.google.com/file/d/${WEBSITE}/view` })
  expect(body.digital).toMatchObject({ ok: true, mimeType: 'application/pdf' })
  expect(calls.every((c) => c.method === 'GET' || c.url.includes('oauth2'))).toBe(true)
})

it('replaces the configured file in place and records it only once Drive confirms', async () => {
  const { POST, PUT } = await api()
  const started = await POST(start())
  expect(started.status).toBe(200)
  const { id } = await started.json()
  // files.update on the configured ID with empty metadata: no new file, name or sharing change.
  const open = calls.find((c) => c.url.includes('/upload/drive/v3/files'))!
  expect(open.method).toBe('PATCH')
  expect(open.url).toContain(`/upload/drive/v3/files/${WEBSITE}?uploadType=resumable`)
  expect(open.body).toBe('{}')
  expect(tables.bulletin_publications[0]).toMatchObject({ status: 'publishing', drive_file_id: WEBSITE })

  const done = await (await PUT(chunk(id))).json()
  expect(done.published).toMatchObject({ revisionId: 'r2', sharingUnchanged: true })
  expect(uploaded).toEqual(PNG)
  expect(tables.bulletin_publications[0]).toMatchObject({ status: 'published', drive_revision_id: 'r2', upload_session: null, error: null })
  expect(calls.some((c) => c.method === 'POST' && c.url.includes('googleapis.com/upload'))).toBe(false)
  expect(calls.some((c) => c.method === 'DELETE' && c.url.includes('googleapis'))).toBe(false)
})

it('never takes a file ID from the browser', async () => {
  const { POST } = await api()
  await POST(start({ fileId: 'someone-elses-file-01', driveFileId: 'x' }))
  expect(calls.filter((c) => c.url.includes('googleapis.com/') && !c.url.includes('oauth2')).every((c) => c.url.includes(WEBSITE))).toBe(true)
})

it('refuses a liturgy that changed, was reopened, or is older than what is published', async () => {
  const { POST } = await api()
  expect((await (await POST(start({ liturgyVersion: 2 }))).json()).code).toBe('liturgyChanged')
  tables.liturgy_drafts[0].status = 'draft'
  expect((await (await POST(start())).json()).code).toBe('unlocked')
  // A manual upload may still go out for an unlocked liturgy (the browser asks first).
  tables.bulletin_publications.push({ id: 'p0', destination: 'website', status: 'published', service_date: '2027-01-03' })
  expect((await (await POST(start({ source: 'manual' }))).json()).code).toBe('stale')
  expect((await (await POST(start({ serviceDate: '2026-12-20' }))).json()).code).toBe('stale')
  expect(calls.some((c) => c.url.includes('/upload/'))).toBe(false)
})

it('lets only one publication per destination run at a time', async () => {
  const { POST } = await api()
  expect((await POST(start())).status).toBe(200)
  const second = await POST(start())
  expect(second.status).toBe(409)
  expect((await second.json()).code).toBe('busy')
})

it('rejects content that is not what it claims, and marks the attempt failed', async () => {
  const { POST, PUT } = await api()
  const { id } = await (await POST(start({ sha256: sha(new Uint8Array(18)) }))).json()
  const res = await PUT(chunk(id, new Uint8Array(18)))
  expect(res.status).toBe(415)
  expect(uploaded).toBeNull()
  expect(tables.bulletin_publications[0].status).toBe('failed')
})

it('does not report success when Drive holds different content', async () => {
  const { POST, PUT } = await api()
  const { id } = await (await POST(start({ sha256: 'a'.repeat(64) }))).json()
  const res = await PUT(chunk(id))
  expect(res.status).toBe(502)
  expect(tables.bulletin_publications[0]).toMatchObject({ status: 'failed' })
})

it('leaves a target of the wrong type, or an unset variable, untouched', async () => {
  files[WEBSITE].mimeType = 'image/jpeg'
  const { POST } = await api()
  expect((await POST(start())).status).toBe(409)
  vi.stubEnv('GOOGLE_DRIVE_WEBSITE_BULLETIN_FILE_ID', '')
  expect((await POST(start())).status).toBe(503)
  expect(calls.some((c) => c.url.includes('/upload/'))).toBe(false)
})
