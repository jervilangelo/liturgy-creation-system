import { afterEach, beforeEach, expect, it, vi } from 'vitest'

vi.mock('../server/googleSheets.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../server/googleSheets.js')>()),
  sheetsConfig: vi.fn(() => ({ auth: { kind: 'key', clientEmail: 'x', privateKey: 'x' }, spreadsheetId: 's', sheetName: 'SongList' })),
  readSongs: vi.fn(async () => [{ title: 'AMAZING GRACE' }, { title: 'BE THOU MY VISION' }]),
}))

const ROOT = '124i25uF3bwmAB_6yBJ_Z_ayBfzhoy4-t'
const SUB = 'subfolder-id-0001'
const at = '2026-12-17T05:00:00.000Z'
const item = (id: string, name: string, mimeType = 'application/pdf') => ({ id, name, mimeType, createdTime: at, modifiedTime: at, size: '2048' })
// The folder as Drive returns it: two pages of results at the top, one subfolder.
const pages: Record<string, { files: object[]; nextPageToken?: string }[]> = {
  [ROOT]: [
    { files: [item('amazing-grace-1', 'Amazing Grace.pdf'), item(SUB, 'Chords (to scan)', 'application/vnd.google-apps.folder')], nextPageToken: 'p2' },
    { files: [item('amazing-grace-2', 'Amazing Grace(1).pdf'), item('notes-file-01', 'Notes.docx', 'application/vnd.google-apps.document')] },
  ],
  [SUB]: [{ files: [item('vision-scan-01', 'Be-Thou-My-Vision.jpg', 'image/jpeg')] }],
}
const SESSION = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=abc123'
let drive: ReturnType<typeof vi.fn>

beforeEach(() => {
  vi.resetModules()
  for (const [key, value] of Object.entries({
    SUPABASE_URL: 'https://auth.test',
    SUPABASE_PUBLISHABLE_KEY: 'test',
    AUTH_ALLOWED_EMAILS: 'planner@example.org',
    GOOGLE_DRIVE_CLIENT_ID: 'client',
    GOOGLE_DRIVE_CLIENT_SECRET: 'secret',
    GOOGLE_DRIVE_REFRESH_TOKEN: 'refresh',
  }))
    vi.stubEnv(key, value)
  drive = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input))
    if (url.pathname === '/auth/v1/user') return Response.json({ email: 'planner@example.org' })
    if (url.hostname === 'oauth2.googleapis.com') return Response.json({ access_token: 'drive-token', expires_in: 3600 })
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer drive-token')
    if (url.pathname === '/drive/v3/files') {
      const parent = /'([^']+)' in parents/.exec(url.searchParams.get('q')!)![1]
      return Response.json(pages[parent][url.searchParams.get('pageToken') ? 1 : 0])
    }
    if (url.pathname.startsWith('/drive/v3/files/')) return new Response('%PDF-1.7 bytes')
    if (url.pathname === '/upload/drive/v3/files' && init?.method === 'POST') return new Response(null, { headers: { location: SESSION } })
    if (String(input) === SESSION) {
      const range = new Headers(init?.headers).get('content-range')!
      if (!range.endsWith('-9/10')) return new Response(null, { status: 308, headers: { range: 'bytes=0-' + range.split(/[ -]/)[2] } })
      pages[ROOT][1].files.push(item('new-upload-01', 'Be Thou My Vision.pdf'))
      return Response.json({ ...item('new-upload-01', 'Be Thou My Vision.pdf'), size: '10' })
    }
    throw new Error('Unexpected request ' + url)
  })
  vi.stubGlobal('fetch', drive)
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

const api = () => import('./chords.js')
const request = (query = '', init: RequestInit = {}, signedIn = true) =>
  new Request('https://example.org/api/chords' + query, {
    ...init,
    headers: { ...(signedIn && { authorization: 'Bearer member' }), ...init.headers },
  })

it('requires the planning account', async () => {
  const { GET } = await api()
  expect((await GET(request('', {}, false))).status).toBe(401)
  expect(drive).not.toHaveBeenCalled()
})

it('lists chord files across result pages and subfolders, skipping other types', async () => {
  const { GET } = await api()
  const res = await GET(request())
  expect(res.status).toBe(200)
  const body = await res.json()
  expect(body.files.map((f: { id: string; folder: string }) => [f.id, f.folder])).toEqual([
    ['amazing-grace-1', ''],
    ['amazing-grace-2', ''],
    ['vision-scan-01', 'Chords (to scan)'],
  ])
  expect(body.folderId).toBe(ROOT)
})

it('streams files in the folder and refuses any other file ID', async () => {
  const { GET } = await api()
  const ok = await GET(request('?file=amazing-grace-1'))
  expect(ok.headers.get('content-type')).toBe('application/pdf')
  expect(await ok.text()).toBe('%PDF-1.7 bytes')
  expect((await GET(request('?file=someone-elses-file'))).status).toBe(404)
  expect((await GET(request('?file=../etc'))).status).toBe(400)
})

it('reports Drive failures without exposing details', async () => {
  drive.mockImplementationOnce(async () => Response.json({ email: 'planner@example.org' }))
  drive.mockImplementationOnce(async () => Response.json({ access_token: 'drive-token', expires_in: 3600 }))
  drive.mockImplementationOnce(async () => Response.json({ error: { errors: [{ reason: 'notFound' }] } }, { status: 404 }))
  const { GET } = await api()
  const res = await GET(request('?fresh=1'))
  expect(res.status).toBe(503)
  expect(await res.text()).not.toContain('drive-token')
})

it('names uploads after the SongList title and refuses duplicates and unknown songs', async () => {
  const { POST } = await api()
  const start = (body: object) => POST(request('', { method: 'POST', body: JSON.stringify(body) }))
  expect((await start({ title: 'AMAZING GRACE', size: 10 })).status).toBe(409)
  expect((await start({ title: 'BE THOU MY VISION', size: 99 * 1024 * 1024 })).status).toBe(413)
  const ok = await start({ title: 'be thou my vision', size: 10 })
  expect(await ok.json()).toEqual({ session: SESSION, chunk: 4 * 1024 * 1024 })
  const create = drive.mock.calls.find(([u, i]) => String(u).includes('/upload/') && i?.method === 'POST')!
  expect(JSON.parse(String(create[1].body))).toEqual({ name: 'Be Thou My Vision.pdf', mimeType: 'application/pdf', parents: [ROOT] })
  // A new CPP song that is not in the SongList keeps its title exactly as typed.
  await start({ title: 'Wonderful, Merciful Saviour', size: 10 })
  const created = drive.mock.calls.filter(([u, i]) => String(u).includes('/upload/') && i?.method === 'POST').at(-1)!
  expect(JSON.parse(String(created[1].body)).name).toBe('Wonderful, Merciful Saviour.pdf')
})

it('relays chunks only to Drive upload sessions and returns the finished file', async () => {
  const { PUT } = await api()
  const chunk = (range: string, bytes: number, session = SESSION) =>
    PUT(request('', { method: 'PUT', headers: { 'x-upload-session': session, 'content-range': range }, body: new Uint8Array(bytes) }))
  expect((await chunk('bytes 0-9/10', 10, 'https://evil.example/upload')).status).toBe(400)
  expect((await chunk('bytes 0-9/10', 4)).status).toBe(400)
  const done = await chunk('bytes 0-9/10', 10)
  expect(await done.json()).toMatchObject({ file: { id: 'new-upload-01', name: 'Be Thou My Vision.pdf' } })
})
