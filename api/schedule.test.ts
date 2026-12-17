import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { POST } from './schedule.js'
import { syncSchedule } from '../server/scheduleSync.js'
import { sheetsFetch } from '../server/googleSheets.js'

vi.mock('../server/googleSheets.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../server/googleSheets.js')>()),
  sheetsFetch: vi.fn(),
}))
const serviceDate = '2026-12-20'
const saved = {
  service_date: serviceDate,
  version: 3,
  template_id: 'regular' as const,
  songs: {},
  assignments: {},
  passages: {},
}
const send = (input: object = { serviceDate, version: 1 }, auth = true) =>
  POST(
    new Request('https://example.org/api/schedule', {
      method: 'POST',
      headers: auth ? { authorization: 'Bearer test-member' } : {},
      body: JSON.stringify(input),
    }),
  )
const sheets = vi.mocked(sheetsFetch)
const config = {
  auth: { kind: 'key' as const, clientEmail: 'test', privateKey: 'test' },
  spreadsheetId: 'fake',
  sheetName: 'Revised',
}
const meta = { properties: { locale: 'en_US' }, sheets: [{ properties: { sheetId: 42, title: 'Revised' } }] }
beforeEach(() => {
  for (const [key, value] of Object.entries({
    SUPABASE_URL: 'https://schedule.test',
    SUPABASE_PUBLISHABLE_KEY: 'test',
    AUTH_ALLOWED_EMAILS: 'planner@example.org',
    GOOGLE_SERVICE_ACCOUNT_EMAIL: 'schedule@example.org',
    GOOGLE_PRIVATE_KEY: 'fake',
    VERCEL_ENV: 'preview',
    MINISTRY_SCHEDULE_SPREADSHEET_ID: 'isolated-test-sheet-abc',
  }))
    vi.stubEnv(key, value)
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(new Headers(init?.headers).get('authorization')).toBe('Bearer test-member')
      if (String(input).endsWith('/auth/v1/user')) return Response.json({ email: 'planner@example.org' })
      expect(String(input)).toContain('/rest/v1/liturgies?service_date=eq.2026-12-20')
      return Response.json([saved])
    }),
  )
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})
it('requires sign-in and rejects supplied fields, invalid dates and versions', async () => {
  expect((await send({}, false)).status).toBe(401)
  for (const body of [
    { serviceDate, version: 1, range: 'A1' },
    { serviceDate: '2026-02-29', version: 1 },
    { serviceDate, version: 0 },
  ])
    expect((await send(body)).status).toBe(400)
  expect(sheets).not.toHaveBeenCalled()
})
it('refuses missing configuration, future versions and absent records', async () => {
  expect((await send({ serviceDate, version: 4 })).status).toBe(409)
  vi.mocked(fetch).mockResolvedValueOnce(Response.json([]))
  expect((await send()).status).toBe(409)
  vi.stubEnv('MINISTRY_SCHEDULE_SPREADSHEET_ID', '')
  expect((await send()).status).toBe(503)
  expect(sheets).not.toHaveBeenCalled()
})
it('rejects a missing worksheet or a competing writer without committing', async () => {
  sheets.mockResolvedValueOnce({ ...meta, sheets: [] })
  expect((await send()).status).toBe(409)
  sheets.mockResolvedValueOnce({ ...meta, namedRanges: [{ name: 'ECCM_LITURGY_SYNC', namedRangeId: 'busy' }] })
  expect((await send()).status).toBe(409)
  expect(sheets).toHaveBeenCalledTimes(2)
})
it('releases only its own lock after a read failure', async () => {
  sheets
    .mockResolvedValueOnce(meta)
    .mockResolvedValueOnce({})
    .mockRejectedValueOnce(new Error('private'))
    .mockResolvedValueOnce({})
  const result = await send()
  expect(result.status).toBe(502)
  expect(await result.text()).not.toContain('private')
  const id = JSON.parse(String(sheets.mock.calls[1][2]?.body)).requests[0].addNamedRange.namedRange.namedRangeId
  expect(JSON.parse(String(sheets.mock.calls[3][2]?.body))).toEqual({
    requests: [{ deleteNamedRange: { namedRangeId: id } }],
  })
})
it('does not write when a newer version supersedes a retry before the batch', async () => {
  const planner = await import('../server/schedule.js')
  const plan = vi.spyOn(planner, 'planSchedule').mockReturnValue({ requests: [{ updateCells: {} }], col: 3 })
  try {
    const grid = { sheets: [{ properties: { sheetId: 42 } }] }
    sheets
      .mockResolvedValueOnce(meta)
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce(grid)
      .mockResolvedValueOnce(grid)
      .mockResolvedValueOnce({})
    const latest = vi
      .fn()
      .mockResolvedValueOnce(saved)
      .mockResolvedValueOnce({ ...saved, version: 4 })
    await expect(syncSchedule(config, latest, 1)).rejects.toThrow(/changed/)
    expect(plan.mock.calls[0][1].version).toBe(3)
    expect(JSON.stringify(sheets.mock.calls)).not.toContain('updateCells')
  } finally {
    plan.mockRestore()
  }
})
