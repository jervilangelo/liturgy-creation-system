import { createHmac, generateKeyPairSync } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isoToSerial } from '../shared/songs'
import { POST } from './last-sung'

/**
 * Exercises the endpoint against an in-memory fake of the Google APIs.
 * No real spreadsheet is read or written.
 */

const SECRET = 'test-secret'
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })

function token(claims: object, secret = SECRET) {
  const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
  const unsigned = `${enc({ alg: 'HS256', typ: 'JWT' })}.${enc(claims)}`
  return `${unsigned}.${createHmac('sha256', secret).update(unsigned).digest('base64url')}`
}
const validToken = () => token({ email: 'leader@example.org', exp: Math.floor(Date.now() / 1000) + 600 })

// Sheet layout mirrors the real one: notes above the header, extra columns, dates as serials.
let sheet: unknown[][]
let writes: { range: string; values: unknown[][] }[]

function fakeGoogle(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = String(input)
  if (url.startsWith('https://oauth2.googleapis.com/token')) {
    return Promise.resolve(Response.json({ access_token: 'ya29.fake', expires_in: 3600 }))
  }
  if (url.includes('/values:batchUpdate')) {
    const body = JSON.parse(String(init?.body))
    expect(body.valueInputOption).toBe('RAW')
    for (const d of body.data) {
      writes.push(d)
      const [, col, row] = /!([A-Z]+)(\d+)$/.exec(d.range)!
      expect(col).toBe('C') // Last Sung only
      sheet[Number(row) - 1][2] = d.values[0][0]
    }
    return Promise.resolve(Response.json({}))
  }
  if (url.includes('/values/')) return Promise.resolve(Response.json({ values: sheet }))
  return Promise.resolve(new Response('not found', { status: 404 }))
}

const request = (body: unknown, auth: string | null = validToken()) =>
  new Request('https://app.example/api/last-sung', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(auth ? { authorization: `Bearer ${auth}` } : {}) },
    body: JSON.stringify(body),
  })

beforeEach(() => {
  sheet = [
    ['Current Date', 46371, 'Legend'],
    ['ECCM SONG LISTS'],
    [],
    ['TITLE OF SONGS', 'Lyrics Link', 'Last Sung', 'WORDS AND MUSIC BY', 'THEME', 'Remarks', 'Chords Link'],
    ['AMAZING GRACE', 'Lyrics', isoToSerial('2026-10-04'), 'John Newton', 'Grace', '', 'Chords'],
    ['IT IS WELL', 'Lyrics', isoToSerial('2027-01-10'), '', '', '', ''],
    ['TWIN', '', '', '', '', '', ''],
    ['TWIN', '', '', '', '', '', ''],
    ['BEHOLD THE LAMB (COMMUNION HYMN)', '', isoToSerial('2026-12-06'), '', '', '', ''],
  ]
  writes = []
  vi.stubEnv('AUTH_JWT_SECRET', SECRET)
  vi.stubEnv('GOOGLE_SERVICE_ACCOUNT_EMAIL', 'sync@test.iam.gserviceaccount.com')
  vi.stubEnv('GOOGLE_PRIVATE_KEY', privateKey.export({ type: 'pkcs8', format: 'pem' }).toString())
  vi.stubEnv('SONGLIST_SPREADSHEET_ID', 'test-sheet')
  vi.stubGlobal('fetch', vi.fn(fakeGoogle))
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('POST /api/last-sung', () => {
  it('refuses everything when sign-in is not configured', async () => {
    vi.stubEnv('AUTH_JWT_SECRET', '')
    const res = await POST(request({ serviceDate: '2026-12-20', songs: ['AMAZING GRACE'] }))
    expect(res.status).toBe(503)
    expect(writes).toHaveLength(0)
  })

  it('rejects missing, forged, expired and non-allowlisted tokens', async () => {
    const body = { serviceDate: '2026-12-20', songs: ['AMAZING GRACE'] }
    expect((await POST(request(body, null))).status).toBe(401)
    expect((await POST(request(body, token({ exp: 9e9 }, 'wrong-secret')))).status).toBe(401)
    expect((await POST(request(body, token({ exp: 1 }))))).toMatchObject({ status: 401 })
    vi.stubEnv('AUTH_ALLOWED_EMAILS', 'someone@else.org')
    expect((await POST(request(body))).status).toBe(403)
    expect(writes).toHaveLength(0)
  })

  it('validates the request', async () => {
    expect((await POST(request({ serviceDate: '2026-13-40', songs: ['A'] }))).status).toBe(400)
    expect((await POST(request({ serviceDate: '2026-12-20', songs: [] }))).status).toBe(400)
    expect((await POST(request({ serviceDate: '2026-12-20', songs: [42] }))).status).toBe(400)
    expect((await POST(request({ serviceDate: '2099-01-04', songs: ['A'] }))).status).toBe(400)
  })

  it('updates Last Sung only, with the service date, and verifies it', async () => {
    const res = await POST(
      request({
        serviceDate: '2026-12-20',
        songs: ['Amazing Grace', 'AMAZING GRACE', 'It Is Well', 'Twin', 'Gone Song', 'BEHOLD THE LAMB (COMMUNION HYMN)'],
      }),
    )
    const body = await res.json()
    expect(res.status).toBe(200)
    expect(body).toEqual({
      verified: true,
      updated: ['AMAZING GRACE', 'BEHOLD THE LAMB (COMMUNION HYMN)'],
      unchanged: ['IT IS WELL'], // newer date kept
      notFound: ['Gone Song'],
      ambiguous: ['Twin'],
    })
    expect(writes.map((w) => w.range)).toEqual(["'SongList'!C5", "'SongList'!C9"])
    expect(sheet[4]).toEqual(['AMAZING GRACE', 'Lyrics', isoToSerial('2026-12-20'), 'John Newton', 'Grace', '', 'Chords'])
    expect(sheet[0]).toEqual(['Current Date', 46371, 'Legend'])
  })

  it('is idempotent on retry', async () => {
    const body = { serviceDate: '2026-12-20', songs: ['Amazing Grace'] }
    await POST(request(body))
    writes = []
    const res = await POST(request(body))
    expect(await res.json()).toMatchObject({ verified: true, updated: [], unchanged: ['AMAZING GRACE'] })
    expect(writes).toHaveLength(0)
  })

  it('finds rows by title after the sheet is re-sorted', async () => {
    const [header, ...rest] = sheet.slice(3)
    sheet = [header, ...rest.reverse()]
    await POST(request({ serviceDate: '2026-12-20', songs: ['Amazing Grace'] }))
    const row = sheet.findIndex((r) => r[0] === 'AMAZING GRACE')
    expect(writes.map((w) => w.range)).toEqual([`'SongList'!C${row + 1}`])
  })

  it('reports failure when Google Sheets is unavailable', async () => {
    vi.stubGlobal('fetch', vi.fn(async (u: RequestInfo | URL, i?: RequestInit) =>
      String(u).includes('sheets.googleapis.com') ? new Response('down', { status: 503 }) : fakeGoogle(u, i),
    ))
    const res = await POST(request({ serviceDate: '2026-12-20', songs: ['Amazing Grace'] }))
    expect(res.status).toBe(502)
    expect(await res.json()).not.toHaveProperty('verified')
  })
})
