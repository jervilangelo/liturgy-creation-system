import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanReference, countVerses, VerseBoundedCache } from '../shared/scripture.js'
import { GET } from './scripture.js'

const PLANNING = 'eccmplanning@eccm-liturgy.invalid'
const TOKEN = 'esv-secret-token-123'
let esvCalls: string[] = []
let esvReply: (q: string) => Response
let ip = 0

const JOHN_11_35 = { canonical: 'John 11:35', passages: ['  [35] Jesus wept. (ESV)'] }

function fake(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = String(input)
  if (url.startsWith('https://sb.test/auth/v1/user')) {
    const t = new Headers(init?.headers).get('authorization')
    return Promise.resolve(t === 'Bearer planning' ? Response.json({ email: PLANNING }) : new Response('{}', { status: 401 }))
  }
  if (url.startsWith('https://api.esv.org/v3/passage/text/')) {
    expect(new Headers(init?.headers).get('authorization')).toBe(`Token ${TOKEN}`)
    const q = new URL(url).searchParams.get('q')!
    esvCalls.push(q)
    return Promise.resolve(esvReply(q))
  }
  return Promise.resolve(new Response('nope', { status: 404 }))
}

const get = (q: string | null, auth: string | null = 'planning') =>
  GET(
    new Request(`https://app.example/api/scripture${q === null ? '' : `?q=${encodeURIComponent(q)}`}`, {
      headers: { 'x-forwarded-for': `10.1.0.${++ip}`, ...(auth ? { authorization: `Bearer ${auth}` } : {}) },
    }),
  )

beforeEach(() => {
  esvCalls = []
  esvReply = () => Response.json(JOHN_11_35)
  vi.stubEnv('VITE_SUPABASE_URL', 'https://sb.test')
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test')
  vi.stubEnv('AUTH_ALLOWED_EMAILS', PLANNING)
  vi.stubEnv('ESV_API_KEY', TOKEN)
  vi.stubGlobal('fetch', vi.fn(fake))
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('GET /api/scripture', () => {
  it('authorizes REST passages and preserves text while keeping provider credentials server-side',async()=>{
    vi.stubEnv('REST_API_BIBLE','test-key')
    const content='  [1] Synthetic sample.'
    const provider=vi.fn(()=>Response.json({data:{content,copyright:'Test notice',id:'ROM.8.1-ROM.8.39'},meta:{fumsToken:'view'}}))
    vi.stubGlobal('fetch',async(input:RequestInfo|URL,init?:RequestInit)=>{
      if(!String(input).startsWith('https://rest.api.bible/'))return fake(input,init)
      expect(String(input)).toContain('/78a9f6124f344018-01/passages/ROM.8?')
      expect(new Headers(init?.headers).get('api-key')).toBe('test-key')
      return provider()
    })
    const call=(edition:string,q:string,auth='planning')=>GET(new Request('https://app.example/api/scripture?'+new URLSearchParams({edition,q}),
      {headers:{authorization:'Bearer '+auth,'x-vercel-ip-country':'GB'}}))
    expect((await call('NIV','Romans 8','bad')).status).toBe(401)
    expect((await call('KJV','Romans 8')).status).toBe(403)
    expect((await call('NIV','Tobit 1')).status).toBe(400)
    expect((await call('NASB95','Romans 8')).status).toBe(400)
    const response=await (await call('NIV','Rom 8')).json()
    expect(response).toMatchObject({canonical:'Romans 8',text:content,edition:'NIV',copyright:'Test notice'})
    expect(JSON.stringify(response)).not.toContain('test-key')
    expect(provider).toHaveBeenCalledTimes(1)
  })
  it('requires the signed-in planning account', async () => {
    expect((await get('John 11:35', null)).status).toBe(401)
    expect((await get('John 11:35', 'someone-else')).status).toBe(401)
    expect(esvCalls).toHaveLength(0)
  })

  it('returns the ESV text exactly, with the canonical reference, and never the token', async () => {
    const res = await get('  jn   11:35 ')
    const body = await res.json()
    expect(res.status).toBe(200)
    expect(body).toEqual({ canonical: 'John 11:35', text: '[35] Jesus wept. (ESV)', verses: 1, limited: false })
    expect(JSON.stringify(body)).not.toContain(TOKEN)
    expect(esvCalls).toEqual(['jn 11:35'])
  })

  it('serves repeated requests from the bounded cache', async () => {
    await get('Romans 8:28-39 ')
    await get('romans 8:28-39')
    expect(esvCalls).toHaveLength(1)
  })

  it('rejects empty and malformed references without calling the ESV', async () => {
    for (const q of [null, '   ', '12:4', '<script>', 'a'.repeat(200)]) expect((await get(q)).status).toBe(400)
    expect(esvCalls).toHaveLength(0)
  })

  it('reports unknown or misspelled books', async () => {
    esvReply = () => Response.json({ canonical: '', passages: [] })
    const res = await get('Hebrus 7')
    expect(res.status).toBe(404)
    expect((await res.json()).error).toMatch(/No passage matches “Hebrus 7”/)
  })

  it('flags passages the ESV shortened to its limits', async () => {
    esvReply = () => Response.json({ canonical: 'Genesis 1–25', passages: ['[1] In the beginning… (ESV)'] })
    expect((await (await get('Genesis 1-50')).json()).limited).toBe(true)
  })

  it('explains a missing or refused key, rate limits and outages', async () => {
    vi.stubEnv('ESV_API_KEY', '')
    expect((await get('Psalm 91:1')).status).toBe(503)
    vi.stubEnv('ESV_API_KEY', TOKEN)
    esvReply = () => new Response('{}', { status: 401 })
    expect((await get('Psalm 91:2')).status).toBe(503)
    esvReply = () => new Response('{}', { status: 429 })
    expect((await get('Psalm 91:3')).status).toBe(429)
    vi.stubGlobal('fetch', vi.fn((u: RequestInfo | URL, i?: RequestInit) =>
      String(u).startsWith('https://api.esv.org') ? Promise.reject(new TypeError('offline')) : fake(u, i),
    ))
    expect((await get('Psalm 91:4')).status).toBe(502)
  })

  it('rate-limits bursts from one client', async () => {
    const same = () => GET(new Request('https://app.example/api/scripture?q=Psalm%2023', { headers: { 'x-forwarded-for': '203.0.113.7', authorization: 'Bearer planning' } }))
    const statuses = []
    for (let i = 0; i < 32; i++) statuses.push((await same()).status)
    expect(statuses.filter((s) => s === 429)).toHaveLength(2)
  })
})

describe('scripture helpers', () => {
  it('cleans references', () => {
    expect(cleanReference(' Genesis  1:26–2:3 ')).toBe('Genesis 1:26-2:3')
    expect(cleanReference('1 John 4')).toBe('1 John 4')
    expect(cleanReference('')).toBeNull()
  })
  it('counts verses by their markers', () => {
    expect(countVerses('[1] a [2] b\n\n  [3] c (ESV)')).toBe(3)
  })
  it('never caches more than 500 verses', () => {
    const c = new VerseBoundedCache(500)
    c.set('a', { canonical: 'A', text: '', verses: 300 })
    c.set('b', { canonical: 'B', text: '', verses: 150 })
    c.set('c', { canonical: 'C', text: '', verses: 100 })
    expect(c.total()).toBeLessThanOrEqual(500)
    expect(c.get('a')).toBeUndefined()
    c.set('huge', { canonical: 'H', text: '', verses: 501 })
    expect(c.get('huge')).toBeUndefined()
  })
})
