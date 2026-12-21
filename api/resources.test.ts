import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanResourceUrl, matchesResource, parseDirectory, type ResourceEntry } from '../shared/resources.js'
import { GET } from './resources.js'

const PLANNING = 'eccmplanning@eccm-liturgy.invalid'
let ip = 0

// Invented links: the real directory lives only in the server environment.
const DIRECTORY: ResourceEntry[] = [
  { id: 'plan-sheet', title: 'Planning Sheet', description: 'Shared plan.', category: 'Service Planning', kind: 'sheets', url: 'https://docs.google.com/spreadsheets/d/abc/edit?gid=5#gid=5' },
  { id: 'verses', title: 'Verses', description: 'Call to worship.', category: 'Service Planning', kind: 'docs', url: 'https://docs.google.com/document/d/def/edit#heading=h.x1' },
  { id: 'room', title: 'Meeting Room', description: 'Weekly meeting.', category: 'Service Planning', kind: 'meet', url: 'https://meet.google.com/aaa-bbbb-ccc' },
  { id: 'site', title: 'Website', description: 'Church website.', category: 'Church Website', kind: 'website', url: 'https://example.org/' },
]

function fake(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  if (String(input).startsWith('https://sb.test/auth/v1/user')) {
    const t = new Headers(init?.headers).get('authorization')
    return Promise.resolve(t === 'Bearer planning' ? Response.json({ email: PLANNING }) : new Response('{}', { status: 401 }))
  }
  return Promise.resolve(new Response('nope', { status: 404 }))
}

const get = (auth: string | null = 'planning', from = `10.2.0.${++ip}`) =>
  GET(new Request('https://app.example/api/resources', { headers: { 'x-forwarded-for': from, ...(auth ? { authorization: `Bearer ${auth}` } : {}) } }))

beforeEach(() => {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://sb.test')
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test')
  vi.stubEnv('AUTH_ALLOWED_EMAILS', PLANNING)
  vi.stubEnv('RESOURCES_DIRECTORY', JSON.stringify(DIRECTORY))
  vi.stubGlobal('fetch', vi.fn(fake))
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('GET /api/resources', () => {
  it('refuses requests without a session and reveals no links', async () => {
    for (const auth of [null, 'expired']) {
      const res = await get(auth)
      expect(res.status).toBe(401)
      const body = await res.text()
      expect(body).not.toContain('docs.google.com')
      expect(res.headers.get('cache-control')).toBe('no-store')
    }
  })

  it('gives the signed-in planning account the directory, uncached', async () => {
    const res = await get()
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect((await res.json()).resources).toEqual(DIRECTORY)
  })

  it('rate-limits one address', async () => {
    const statuses = []
    for (let i = 0; i < 32; i++) statuses.push((await get('planning', '10.9.9.9')).status)
    expect(statuses.slice(0, 30).every((s) => s === 200)).toBe(true)
    expect(statuses.at(-1)).toBe(429)
  })

  it('answers 503 without details when the directory is missing or invalid', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    for (const value of ['', '{', '[{"id":"x"}]']) {
      vi.stubEnv('RESOURCES_DIRECTORY', value)
      const res = await get()
      expect(res.status).toBe(503)
      expect(await res.json()).toEqual({ error: 'The resource directory is not available right now.' })
    }
    quiet.mockRestore()
  })
})

describe('resource directory', () => {
  const entry = (over: Partial<ResourceEntry>) => JSON.stringify([{ ...DIRECTORY[0], ...over }])

  it('removes tracking parameters but keeps sheet ids and anchors', () => {
    expect(cleanResourceUrl('https://docs.google.com/spreadsheets/d/abc/edit?gid=5&fbclid=IwZX&utm_source=fb#gid=5')).toBe('https://docs.google.com/spreadsheets/d/abc/edit?gid=5#gid=5')
    expect(cleanResourceUrl('https://docs.google.com/document/d/def/edit?fbclid=1#heading=h.gjdgxs')).toBe('https://docs.google.com/document/d/def/edit#heading=h.gjdgxs')
    expect(parseDirectory(entry({ url: 'https://docs.google.com/x/edit?fbclid=1' }))[0].url).toBe('https://docs.google.com/x/edit')
  })

  it('refuses unsafe or mismatched links, duplicates and unknown fields', () => {
    expect(() => parseDirectory(entry({ url: 'http://docs.google.com/x' }))).toThrow(/https/)
    expect(() => parseDirectory(entry({ url: 'javascript:alert(1)' }))).toThrow()
    expect(() => parseDirectory(entry({ url: 'https://evil.example/x' }))).toThrow(/match its type/)
    expect(() => parseDirectory(entry({ category: 'Other' as never }))).toThrow(/category/)
    expect(() => parseDirectory(entry({ kind: 'dropbox' as never }))).toThrow(/type/)
    expect(() => parseDirectory(JSON.stringify([DIRECTORY[0], { ...DIRECTORY[1], id: DIRECTORY[0].id }]))).toThrow(/repeats the id/)
    expect(() => parseDirectory(JSON.stringify([DIRECTORY[0], { ...DIRECTORY[0], id: 'other' }]))).toThrow(/repeats another/)
  })

  it('searches by name, description, category and type', () => {
    const find = (q: string) => DIRECTORY.filter((r) => matchesResource(r, q)).map((r) => r.id)
    expect(find('')).toHaveLength(4)
    expect(find('sheets')).toEqual(['plan-sheet'])
    expect(find('google meet')).toEqual(['room'])
    expect(find('worship call')).toEqual(['verses'])
    expect(find('church')).toEqual(['site'])
    expect(find('service planning')).toEqual(['plan-sheet', 'verses', 'room'])
    expect(find('nothing here')).toEqual([])
  })
})
