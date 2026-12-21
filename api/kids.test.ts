import { generateKeyPairSync } from 'node:crypto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { FakeSheet, fixtureGrid } from '../shared/kids.fixture'
import type { GridRow } from '../shared/kids'

// A fake Google Sheets (the synthetic curriculum, a Tracker and a Fund) and a fake Supabase REST API.
const ID = 'test-kids-spreadsheet-0001'
const LIVE = '1MR3YNLHeV09KYyP2T-vlZjEUu0T_i0-ACAvc60mfc-s'
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 1024, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } })
const s = (v: string) => ({ userEnteredValue: { stringValue: v }, formattedValue: v })
const dv = (values: string[]) => ({ condition: { type: 'ONE_OF_LIST', values: values.map((userEnteredValue) => ({ userEnteredValue })) }, strict: true })

type Row = Record<string, unknown>
let curriculum: FakeSheet
let tracker: GridRow[]
let tables: Record<string, Row[]>
let batches: object[][]

function trackerGrid(): GridRow[] {
  const task = (activity: string, person: string, status: string, n?: number): GridRow => ({
    values: [{}, n ? s(String(n)) : {}, s(activity), { ...s(person), dataValidation: dv(['Pam G', 'Jen', 'Vanj']) }, { ...s(status), dataValidation: dv([' Not Started', 'Ongoing', 'Completed']) }],
  })
  return [{ values: [{}, s('Lesson No.'), s('Activity'), s('Person'), s('Status')] }, task('Transfer/Synthesize', 'Jen', 'Completed', 24), task('Translate', '', ' Not Started')]
}
const fund: GridRow[] = [
  { values: [s('Sunday'), s('Food'), s('Drinks'), s('Estimated Budget')] },
  ...[['1st', 'Pandesal + mayo', 'Water', 200], ['2nd', 'Biscuits', 'Juice', 200], ['3rd', 'Pandesal + scrambled egg', 'Water', 300], ['4th', 'Biscuits', 'Juice', 200]].map(([a, b, c, d]) => ({
    values: [s(a as string), s(b as string), s(c as string), { effectiveValue: { numberValue: d as number } }],
  })),
]

const matches = (row: Row, params: URLSearchParams) =>
  [...params].every(([k, v]) => ['select', 'order', 'limit'].includes(k) || String(row[k] ?? '') === v.slice(v.indexOf('.') + 1))

beforeEach(() => {
  vi.resetModules()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-21T02:00:00Z'))
  for (const [k, v] of Object.entries({
    SUPABASE_URL: 'https://db.test',
    SUPABASE_PUBLISHABLE_KEY: 'test',
    AUTH_ALLOWED_EMAILS: 'planner@example.org',
    GOOGLE_SERVICE_ACCOUNT_EMAIL: 'sa@test.iam.gserviceaccount.com',
    GOOGLE_PRIVATE_KEY: privateKey,
    KIDS_MINISTRY_SPREADSHEET_ID: ID,
    VERCEL_ENV: '',
  }))
    vi.stubEnv(k, v)
  curriculum = new FakeSheet(fixtureGrid())
  // The fixture's Feb 14 duplicate is resolved here so a cancellation can go through.
  const l29 = curriculum.grid.findIndex((r) => r.values?.[1]?.userEnteredValue?.stringValue === '29')
  curriculum.grid[l29].values![0].userEnteredValue = { numberValue: 46439 } // 2027-02-21
  curriculum.recalc()
  tracker = trackerGrid()
  tables = { kids_ministry_schedule_history: [], kids_ministry_class_metadata: [] }
  batches = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const url = new URL(String(input))
      const method = init.method ?? 'GET'
      if (url.pathname === '/auth/v1/user') return Response.json({ email: 'planner@example.org' })
      if (url.hostname === 'oauth2.googleapis.com') return Response.json({ access_token: 'sheets-token', expires_in: 3600 })
      if (url.hostname === 'sheets.googleapis.com') {
        expect(url.pathname).toContain(ID)
        if (method === 'POST' && url.pathname.endsWith(':batchUpdate')) {
          const { requests } = JSON.parse(String(init.body))
          batches.push(requests)
          const touchesTracker = requests.some((r: { updateCells?: { range: { sheetId: number } } }) => r.updateCells?.range.sheetId === 22)
          if (touchesTracker) for (const r of requests) applyTracker(r)
          else curriculum.apply(requests)
          return Response.json({})
        }
        const ranges = url.searchParams.getAll('ranges')
        if (!ranges.length) return Response.json({ properties: { locale: 'en_US' }, sheets: [['New City Catechism Curriculum', 11], ['Tracker', 22], ['Fund', 33]].map(([title, sheetId]) => ({ properties: { title, sheetId } })) })
        const grids: Record<string, GridRow[]> = { 'New City Catechism Curriculum': curriculum.grid, Tracker: tracker, Fund: fund }
        return Response.json({ sheets: ranges.map((r) => /'([^']+)'/.exec(r)![1]).map((title) => ({ properties: { title }, data: [{ rowData: structuredClone(grids[title]) }] })) })
      }
      if (url.hostname === 'db.test') {
        const table = url.pathname.split('/').pop()!
        const rows = tables[table]
        if (method === 'GET') return Response.json(rows.filter((r) => matches(r, url.searchParams)))
        if (method === 'POST') {
          const row = { status: 'applying', created_at: new Date().toISOString(), ...JSON.parse(String(init.body)) }
          if (rows.some((r) => r.id === row.id) || rows.some((r) => r.status === 'applying')) return Response.json({ code: '23505' }, { status: 409 })
          rows.push(row)
          return new Response(null, { status: 201 })
        }
        if (method === 'PATCH') {
          for (const r of rows.filter((r) => matches(r, url.searchParams))) Object.assign(r, JSON.parse(String(init.body)))
          return new Response(null, { status: 204 })
        }
      }
      throw new Error('Unexpected request ' + method + ' ' + url)
    }),
  )
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

function applyTracker(r: { updateCells: { range: { startRowIndex: number; startColumnIndex: number }; rows: { values: GridRow['values'] }[] } }) {
  const cell = r.updateCells.rows[0].values![0]
  const target = tracker[r.updateCells.range.startRowIndex].values![r.updateCells.range.startColumnIndex]
  const value = cell.userEnteredValue?.stringValue ?? ''
  Object.assign(target, { userEnteredValue: { stringValue: value }, formattedValue: value })
}

const api = () => import('./kids')
const get = async (auth = true) => (await api()).GET(new Request('https://app.test/api/kids', { headers: auth ? { authorization: 'Bearer t' } : {} }))
const post = async (body: unknown) =>
  (await api()).POST(new Request('https://app.test/api/kids', { method: 'POST', headers: { authorization: 'Bearer t' }, body: JSON.stringify(body) }))
const cancel = { kind: 'cancel', id: 'L:25', reason: 'Conference', reschedule: true, assign: 'date' }
const opId = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

it('answers nothing in production while the module is a work in progress', async () => {
  vi.stubEnv('VERCEL_ENV', 'production')
  vi.stubEnv('KIDS_MINISTRY_SPREADSHEET_ID', LIVE)
  expect((await get()).status).toBe(503)
  expect((await post({ action: 'preview', op: cancel })).status).toBe(503)
  expect(batches).toEqual([])
})

it('requires sign-in', async () => {
  expect((await get(false)).status).toBe(401)
})

it('reads the schedule, tracker and menu', async () => {
  const res = await get()
  expect(res.status).toBe(200)
  const body = await res.json()
  expect(body.writable).toBe(true)
  expect(body.schedule.rows.some((r: { lesson: number }) => r.lesson === 30)).toBe(true)
  expect(body.tracker.lessons[0]).toMatchObject({ lesson: 24, tasks: [{ activity: 'Transfer/Synthesize', person: 'Jen' }, { activity: 'Translate', status: ' Not Started' }] })
  expect(body.menu.map((m: { centavos: number }) => m.centavos)).toEqual([20000, 20000, 30000, 20000])
})

it('is read-only when a preview build points at the live spreadsheet', async () => {
  vi.stubEnv('KIDS_MINISTRY_SPREADSHEET_ID', LIVE)
  vi.stubEnv('VERCEL_ENV', 'preview')
  const res = await post({ action: 'apply', id: opId(1), hash: 'x', op: cancel })
  // The live sheet is never contacted for a write from a preview.
  expect(res.status).toBe(403)
  expect(await res.json()).toMatchObject({ code: 'readOnly', error: expect.stringMatching(/preview reads the live spreadsheet/) })
  expect(batches).toEqual([])
  vi.stubEnv('VERCEL_ENV', 'production')
  vi.stubEnv('KIDS_MINISTRY_SPREADSHEET_ID', ID)
  // Production never writes to a sheet that is not the live one (closed entirely while in progress).
  expect([403, 503]).toContain((await post({ action: 'apply', id: opId(1), hash: 'x', op: cancel })).status)
})

it('previews without writing, then applies the same plan and records undo data', async () => {
  const preview = await (await post({ action: 'preview', op: cancel })).json()
  expect(batches).toEqual([])
  expect(preview.preview.changes.filter((c: { kind: string }) => c.kind === 'moved').length).toBe(6)
  const res = await post({ action: 'apply', id: opId(1), hash: preview.preview.hash, op: cancel })
  expect(res.status).toBe(200)
  const body = await res.json()
  expect(body.verified).toBe(true)
  expect(batches).toHaveLength(1)
  const h = tables.kids_ministry_schedule_history[0]
  expect(h).toMatchObject({ status: 'applied', kind: 'cancel', assign_mode: 'date', reason: 'Conference' })
  expect((h.snapshot as { after: { sig: string }[] }).after.every((a) => a.sig)).toBe(true)
})

it('refuses a stale preview and a repeated submission', async () => {
  const preview = await (await post({ action: 'preview', op: cancel })).json()
  curriculum.grid[11].values![3] = s('Changed in Sheets')
  curriculum.recalc()
  const stale = await post({ action: 'apply', id: opId(1), hash: preview.preview.hash, op: cancel })
  expect(stale.status).toBe(409)
  expect((await stale.json()).code).toBe('stale')
  expect(batches).toEqual([])
  const fresh = await (await post({ action: 'preview', op: cancel })).json()
  expect((await post({ action: 'apply', id: opId(2), hash: fresh.preview.hash, op: cancel })).status).toBe(200)
  const again = await post({ action: 'apply', id: opId(2), hash: fresh.preview.hash, op: cancel })
  expect(again.status).toBe(409)
  expect(batches).toHaveLength(1)
})

it('serializes writers and checks an interrupted write instead of repeating it', async () => {
  tables.kids_ministry_schedule_history.push({ id: opId(9), kind: 'edit', status: 'applying', created_at: new Date().toISOString(), expected: [] })
  const preview = await (await post({ action: 'preview', op: cancel })).json()
  const busy = await post({ action: 'apply', id: opId(1), hash: preview.preview.hash, op: cancel })
  expect(busy.status).toBe(409)
  vi.setSystemTime(new Date('2026-12-21T02:05:00Z'))
  tables.kids_ministry_schedule_history[0].expected = [{ id: 'L:25', date: '2099-01-04', teacher: '', assistants: '', label: '25', title: '', plan: [], guide: [] }]
  const res = await post({ action: 'apply', id: opId(1), hash: preview.preview.hash, op: cancel })
  expect(res.status).toBe(200)
  expect(tables.kids_ministry_schedule_history[0].status).toBe('interrupted')
  expect(batches).toHaveLength(1)
})

it('undoes a cancellation from its history and marks it undone', async () => {
  const preview = await (await post({ action: 'preview', op: cancel })).json()
  await post({ action: 'apply', id: opId(1), hash: preview.preview.hash, op: cancel })
  const undo = { kind: 'restore', historyId: opId(1) }
  const up = await (await post({ action: 'preview', op: undo })).json()
  expect(up.preview.review).toEqual([])
  const res = await post({ action: 'apply', id: opId(2), hash: up.preview.hash, op: undo })
  expect(res.status).toBe(200)
  expect(tables.kids_ministry_schedule_history[0].status).toBe('undone')
  const row = (await res.json()).schedule.rows.find((r: { lesson: number }) => r.lesson === 25)
  expect(row.date).toBe('2027-01-17')
})

it('writes names as plain text, even when they look like formulas', async () => {
  const op = { kind: 'edit', id: 'L:24', expect: { teacher: 'Gil' }, set: { teacher: '=IMPORTXML("https://x")' } }
  const preview = await (await post({ action: 'preview', op })).json()
  expect((await post({ action: 'apply', id: opId(1), hash: preview.preview.hash, op })).status).toBe(200)
  expect(JSON.stringify(batches[0])).toContain('"stringValue":"=IMPORTXML(\\"https://x\\")"')
})

it('reports a conflicting edit with both values', async () => {
  const res = await post({ action: 'preview', op: { kind: 'edit', id: 'L:24', expect: { teacher: 'Someone' }, set: { teacher: 'X' } } })
  expect(res.status).toBe(409)
  expect(await res.json()).toMatchObject({ code: 'conflict', fields: [{ field: 'teacher', yours: 'Someone', sheet: 'Gil' }] })
})

it('updates one Tracker cell and respects the sheet’s own name list', async () => {
  const refused = await post({ action: 'tracker', lesson: 24, row: 3, expect: { person: '', status: ' Not Started' }, set: { person: 'Newcomer' } })
  expect(refused.status).toBe(422)
  expect(batches).toEqual([])
  const ok = await post({ action: 'tracker', lesson: 24, row: 3, expect: { person: '', status: ' Not Started' }, set: { person: 'Vanj', status: 'Ongoing' } })
  expect(ok.status).toBe(200)
  expect(tracker[2].values![3].formattedValue).toBe('Vanj')
  expect(tracker[2].values![4].formattedValue).toBe('Ongoing')
})

it('rejects unknown fields and client-supplied ranges', async () => {
  expect((await post({ action: 'preview', op: { kind: 'edit', id: 'L:24', expect: {}, set: { range: 'A1' } } })).status).toBe(422)
  expect((await post({ action: 'preview', op: { kind: 'edit', id: 'Sheet1!A1', expect: {}, set: {} } })).status).toBe(422)
})
