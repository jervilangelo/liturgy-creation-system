import { authorize, json } from '../server/auth.js'
import { db, DbError } from '../server/bulletinPublishing.js'
import { batchUpdate, kidsConfig, KidsError, readWorkbook, type KidsConfig } from '../server/kidsMinistry.js'
import { rateLimit } from '../server/rateLimit.js'
import {
  ConflictError,
  KIDS_MINISTRY_AVAILABLE,
  isHttpUrl,
  KIDS_SHEETS,
  longDate,
  manilaDate,
  parseCurriculum,
  parseFund,
  parseTracker,
  plan,
  PlanError,
  verify,
  type Context,
  type Link,
  type Op,
  type Plan,
  type Snapshot,
} from '../shared/kids.js'

/**
 * Kids Ministry: GET reads the live workbook; POST previews a change (never writes) or applies it.
 *
 * Applying: one write at a time (a unique "applying" history row), a fresh read, the same plan
 * the person previewed (matched by hash, so an edit made in Sheets meanwhile is caught), one
 * atomic batchUpdate, then a re-read that must match what the plan expected. Nothing is retried
 * on its own: an interrupted write is checked against the sheet before anyone may write again.
 */

const STALE_MS = 2 * 60_000

type History = {
  id: string
  kind: string
  status: string
  op: Op
  snapshot: Snapshot | null
  expected: Plan['expected'] | null
  created_at: string
}

/** While the module is a work in progress, production answers nothing. */
const unavailable = () =>
  !KIDS_MINISTRY_AVAILABLE && process.env.VERCEL_ENV === 'production' ? json({ error: 'Kids Ministry is a work in progress.', code: 'unavailable' }, 503) : null

export async function GET(request: Request) {
  const closed = unavailable()
  if (closed) return closed
  const limit = rateLimit(request, 'kids-read', 40)
  if (!limit.ok) return json({ error: 'Too many refreshes. Retry in a minute.' }, 429)
  const auth = await authorize(request)
  if (!auth.ok) return json({ error: auth.error }, auth.status)
  const k = kidsConfig(request)
  if ('error' in k) return json({ error: k.error }, 503)
  try {
    const book = await readWorkbook(k)
    await settleInterrupted(request, k).catch(() => {})
    return json(payload(k, book))
  } catch (error) {
    return failure(error)
  }
}

function payload(k: KidsConfig, book: Awaited<ReturnType<typeof readWorkbook>>) {
  const schedule = parseCurriculum(book.curriculum)
  return {
    schedule,
    tracker: parseTracker(book.tracker),
    menu: parseFund(book.fund),
    spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${k.spreadsheetId}/edit`,
    sheets: book.sheets,
    writable: k.writable,
    readOnly: k.readOnly ?? null,
    today: manilaDate(),
    fetchedAt: new Date().toISOString(),
  }
}

export async function POST(request: Request) {
  const closed = unavailable()
  if (closed) return closed
  const limit = rateLimit(request, 'kids-write', 30)
  if (!limit.ok) return json({ error: 'Too many requests. Retry in a minute.' }, 429)
  const auth = await authorize(request)
  if (!auth.ok) return json({ error: auth.error }, auth.status)
  const k = kidsConfig(request)
  if ('error' in k) return json({ error: k.error }, 503)
  const text = await request.text()
  if (text.length > 40_000) return json({ error: 'That request is too large.' }, 413)
  let body: Record<string, unknown>
  try {
    body = JSON.parse(text)
  } catch {
    return json({ error: 'Invalid request.' }, 400)
  }
  const action = body.action
  try {
    if (action === 'tracker') return await tracker(request, k, body, auth.email)
    if (action !== 'preview' && action !== 'apply') return json({ error: 'Unknown action.' }, 400)
    // A deployment that may not change this spreadsheet never gets as far as reading it for a write.
    if (action === 'apply' && !k.writable) return json({ error: k.readOnly, code: 'readOnly' }, 403)
    const database = db(request)
    let op = readOp(body.op)
    let undoOf: string | null = null
    if (op.kind === 'restore') {
      undoOf = String((body.op as { historyId?: unknown }).historyId ?? '')
      if (!/^[0-9a-f-]{36}$/i.test(undoOf)) return json({ error: 'Invalid change reference.' }, 400)
      const rows = await database<History[]>(`kids_ministry_schedule_history?id=eq.${undoOf}&select=id,kind,status,snapshot`)
      const h = rows[0]
      if (!h || h.kind !== 'cancel') return json({ error: 'Only a cancellation can be undone.' }, 404)
      if (h.status !== 'applied' || !h.snapshot) return json({ error: h.status === 'undone' ? 'This cancellation was already undone.' : 'This change cannot be undone.' }, 409)
      op = { kind: 'restore', history: h.snapshot }
    }
    const ctx = await context(database)
    const book = await readWorkbook(k, ['curriculum'])
    const sheetId = book.sheets[KIDS_SHEETS.curriculum]
    const schedule = parseCurriculum(book.curriculum)
    const p = plan(schedule, op, ctx, sheetId)
    const preview = { changes: p.changes, blocked: p.blocked, created: p.created, review: p.review, hash: p.hash, writes: p.requests.length }
    if (action === 'preview') return json({ preview, writable: k.writable, readOnly: k.readOnly ?? null })

    // Apply.
    if (!k.writable) return json({ error: k.readOnly, code: 'readOnly' }, 403)
    const id = String(body.id ?? '')
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) return json({ error: 'Invalid request.' }, 400)
    if (body.hash !== p.hash) return json({ error: 'The spreadsheet changed since the preview. Review the updated preview.', code: 'stale', preview }, 409)
    if (p.review.length) return json({ error: 'This change needs review first.', code: 'review', preview }, 409)
    if (!p.requests.length) return json({ error: 'Nothing to change.', code: 'noop' }, 409)
    await settleInterrupted(request, k)
    const summary = describeOp(op, schedule, p).slice(0, 500)
    try {
      await database('kids_ministry_schedule_history', {
        method: 'POST',
        headers: { prefer: 'return=minimal' },
        body: JSON.stringify({
          id,
          kind: op.kind,
          summary,
          reason: op.kind === 'cancel' ? op.reason.slice(0, 300) || null : null,
          assign_mode: op.kind === 'cancel' ? op.assign : op.kind === 'edit' ? (op.assign ?? null) : null,
          op: op.kind === 'restore' ? { kind: 'restore', historyId: undoOf } : op,
          changes: p.changes,
          snapshot: p.snapshot,
          expected: p.expected,
          undo_of: undoOf,
          created_by: auth.email.slice(0, 120),
        }),
      })
    } catch (error) {
      if (error instanceof DbError && error.code === '23505') {
        const mine = await database<History[]>(`kids_ministry_schedule_history?id=eq.${id}&select=status`)
        if (mine[0]) return json({ error: mine[0].status === 'applied' ? 'This change was already saved.' : 'This change is already being saved.', code: 'duplicate' }, 409)
        return json({ error: 'Another change is being saved. Retry in a moment.', code: 'busy' }, 409)
      }
      throw error
    }
    const finish = (patch: Record<string, unknown>) =>
      database(`kids_ministry_schedule_history?id=eq.${id}`, { method: 'PATCH', headers: { prefer: 'return=minimal' }, body: JSON.stringify({ ...patch, completed_at: new Date().toISOString() }) })
    try {
      await batchUpdate(k, p.requests)
    } catch (error) {
      await finish({ status: 'failed', error: String((error as Error).message).slice(0, 1000) }).catch(() => {})
      throw error
    }
    const after = await readWorkbook(k).catch(() => null)
    const problems = after ? verify(parseCurriculum(after.curriculum), p.expected) : ['The sheet could not be read back.']
    if (problems.length) {
      await finish({ status: 'interrupted', error: problems.join('; ').slice(0, 1000) }).catch(() => {})
      return json({ error: 'Google Sheets accepted the change, but it could not be confirmed. Refresh and review the schedule before changing it again.', code: 'unverified' }, 502)
    }
    const fresh = parseCurriculum(after!.curriculum)
    for (const a of p.snapshot.after) a.sig = fresh.rows.find((r) => r.id === a.id)?.sig ?? ''
    await finish({ status: 'applied', snapshot: p.snapshot }).catch(() => {})
    if (undoOf) await database(`kids_ministry_schedule_history?id=eq.${undoOf}`, { method: 'PATCH', headers: { prefer: 'return=minimal' }, body: JSON.stringify({ status: 'undone' }) }).catch(() => {})
    return json({ verified: true, summary, ...payload(k, after!) })
  } catch (error) {
    return failure(error)
  }
}

/** Lessons recorded as completed never move. */
async function context(database: ReturnType<typeof db>): Promise<Context> {
  const rows = await database<{ lesson: number }[]>('kids_ministry_class_metadata?completed=eq.true&select=lesson')
  return { today: manilaDate(), completed: new Set(rows.map((r) => r.lesson)) }
}

/** A write that never reported back is checked against the sheet, never repeated. */
async function settleInterrupted(request: Request, k: KidsConfig) {
  const database = db(request)
  const open = await database<History[]>('kids_ministry_schedule_history?status=eq.applying&select=id,kind,status,expected,created_at')
  for (const h of open) {
    if (Date.now() - Date.parse(h.created_at) < STALE_MS) throw new KidsError('Another change is being saved. Retry in a moment.')
    const book = h.kind === 'tracker' ? null : await readWorkbook(k, ['curriculum'])
    const done = book && h.expected ? verify(parseCurriculum(book.curriculum), h.expected).length === 0 : false
    await database(`kids_ministry_schedule_history?id=eq.${h.id}&status=eq.applying`, {
      method: 'PATCH',
      headers: { prefer: 'return=minimal' },
      body: JSON.stringify(done ? { status: 'applied', completed_at: new Date().toISOString() } : { status: 'interrupted', error: 'The write did not report back. Review the sheet before repeating it.' }),
    })
  }
}

/** Tracker: only the Person and Status cells of one task row, checked against what the person saw. */
async function tracker(request: Request, k: KidsConfig, body: Record<string, unknown>, email: string) {
  if (!k.writable) return json({ error: k.readOnly, code: 'readOnly' }, 403)
  const row = Number(body.row)
  const lesson = Number(body.lesson)
  const expect = body.expect as { person?: unknown; status?: unknown }
  const set = body.set as { person?: unknown; status?: unknown }
  const str = (v: unknown) => (typeof v === 'string' && v.length <= 120 ? v : null)
  if (!Number.isInteger(row) || row < 2 || row > 1000 || !Number.isInteger(lesson) || !expect || !set) return json({ error: 'Invalid request.' }, 400)
  const book = await readWorkbook(k, ['tracker'])
  const t = parseTracker(book.tracker)
  const task = t.lessons.find((l) => l.lesson === lesson)?.tasks.find((x) => x.row === row)
  if (!task) return json({ error: 'That task moved in the Tracker. Refresh and try again.', code: 'stale' }, 409)
  if (str(expect.person) !== task.person || str(expect.status) !== task.status) {
    return json({ error: 'The Tracker was changed by someone else.', code: 'conflict', fields: [{ field: 'person', yours: expect.person, sheet: task.person }, { field: 'status', yours: expect.status, sheet: task.status }] }, 409)
  }
  const person = set.person === undefined ? task.person : str(set.person)?.trim()
  const status = set.status === undefined ? task.status : str(set.status)
  if (person === null || person === undefined || status === null) return json({ error: 'Invalid request.' }, 400)
  if (person && t.strictPeople && t.people.length && !t.people.includes(person)) {
    return json({ error: `The Tracker only accepts names from its own list (${t.people.join(', ')}). Add “${person}” to that list in Google Sheets first.`, code: 'validation' }, 422)
  }
  if (status && t.statuses.length && !t.statuses.includes(status)) return json({ error: 'Choose one of the Tracker statuses.', code: 'validation' }, 422)
  const sheetId = book.sheets[KIDS_SHEETS.tracker]
  const cell = (col: number, value: string) => ({
    updateCells: { range: { sheetId, startRowIndex: row - 1, endRowIndex: row, startColumnIndex: col, endColumnIndex: col + 1 }, rows: [{ values: [value ? { userEnteredValue: { stringValue: value } } : {}] }], fields: 'userEnteredValue' },
  })
  const requests = [...(person !== task.person ? [cell(3, person)] : []), ...(status !== task.status ? [cell(4, status)] : [])]
  if (!requests.length) return json({ error: 'Nothing to change.', code: 'noop' }, 409)
  const database = db(request)
  const id = crypto.randomUUID()
  await settleInterrupted(request, k)
  try {
    await database('kids_ministry_schedule_history', {
      method: 'POST',
      headers: { prefer: 'return=minimal' },
      body: JSON.stringify({ id, kind: 'tracker', summary: `Tracker · Lesson ${lesson} · ${task.activity}`.slice(0, 500), op: { lesson, row, set: { person, status } }, created_by: email.slice(0, 120) }),
    })
  } catch (error) {
    if (error instanceof DbError && error.code === '23505') return json({ error: 'Another change is being saved. Retry in a moment.', code: 'busy' }, 409)
    throw error
  }
  try {
    await batchUpdate(k, requests)
  } catch (error) {
    await database(`kids_ministry_schedule_history?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify({ status: 'failed', error: String((error as Error).message).slice(0, 1000) }) }).catch(() => {})
    throw error
  }
  const after = parseTracker((await readWorkbook(k, ['tracker'])).tracker)
  const now = after.lessons.find((l) => l.lesson === lesson)?.tasks.find((x) => x.row === row)
  const ok = now?.person === person && now?.status === status
  await database(`kids_ministry_schedule_history?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify({ status: ok ? 'applied' : 'interrupted', completed_at: new Date().toISOString() }) }).catch(() => {})
  if (!ok) return json({ error: 'The Tracker could not be confirmed. Refresh and check it.', code: 'unverified' }, 502)
  return json({ verified: true, tracker: after })
}

/* ── Input validation: the browser describes the change, never cell contents or ranges ── */

function readOp(input: unknown): Op {
  const o = (input ?? {}) as Record<string, unknown>
  const id = (v: unknown) => {
    if (typeof v !== 'string' || v.length > 260 || !/^[LS]:/.test(v)) throw new PlanError('Invalid class reference.')
    return v
  }
  const text = (v: unknown, max: number) => {
    if (typeof v !== 'string' || v.length > max) throw new PlanError('A field is too long.')
    return v
  }
  const date = (v: unknown) => {
    if (v === null) return null
    if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new PlanError('Invalid date.')
    return v
  }
  const links = (v: unknown): Link[] => {
    if (!Array.isArray(v) || v.length > 10) throw new PlanError('Invalid links.')
    return v.map((l) => {
      const label = text((l as Link)?.label, 200)
      const url = text((l as Link)?.url, 2000).trim()
      if (!isHttpUrl(url)) throw new PlanError('Links must start with http:// or https://.')
      return { label, url, kind: 'link' as const }
    })
  }
  const fields = (v: unknown) => {
    const f = (v ?? {}) as Record<string, unknown>
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(f)) {
      if (key === 'title' || key === 'label') out[key] = text(f[key], 300)
      else if (key === 'teacher' || key === 'assistants') out[key] = text(f[key], 200)
      else if (key === 'plan' || key === 'guide') out[key] = links(f[key])
      else if (key === 'date') out[key] = date(f[key])
      else throw new PlanError('Invalid field.')
    }
    return out
  }
  const assign = (v: unknown) => (v === 'lesson' ? 'lesson' : 'date') as 'date' | 'lesson'
  switch (o.kind) {
    case 'edit':
      return { kind: 'edit', id: id(o.id), expect: fields(o.expect), set: fields(o.set), assign: assign(o.assign) }
    case 'cancel':
      return { kind: 'cancel', id: id(o.id), reason: text(o.reason ?? '', 120), label: o.label === undefined ? undefined : text(o.label, 200), reschedule: o.reschedule !== false, assign: assign(o.assign) }
    case 'add':
      return { kind: 'add', date: date(o.date) ?? '', label: text(o.label, 200) }
    case 'restore':
      return { kind: 'restore', history: { before: [], after: [], inserted: [] } }
    default:
      throw new PlanError('Unknown change.')
  }
}

function describeOp(op: Op, s: ReturnType<typeof parseCurriculum>, p: Plan): string {
  const name = (id: string) => {
    const r = s.rows.find((x) => x.id === id)
    return r ? (r.lesson !== null ? `Lesson ${r.lesson}` : r.label || r.title) : 'Entry'
  }
  const moved = p.changes.filter((c) => c.kind === 'moved' || c.kind === 'new-date').length
  if (op.kind === 'cancel') {
    const r = s.rows.find((x) => x.id === op.id)
    return `Cancelled ${longDate(r!.date!)} (${name(op.id)})` + (op.reschedule ? ` · ${moved} lesson${moved === 1 ? '' : 's'} rescheduled` : ' · lesson left unscheduled')
  }
  if (op.kind === 'add') return `Added “${op.label}” on ${longDate(op.date)}`
  if (op.kind === 'restore') return `Undid a cancellation · ${moved} lesson${moved === 1 ? '' : 's'} restored`
  return `Updated ${name(op.id)}` + (moved > 1 ? ` · ${moved - 1} later lesson${moved === 2 ? '' : 's'} moved` : '')
}

function failure(error: unknown) {
  if (error instanceof ConflictError) return json({ error: error.message, code: 'conflict', fields: error.fields }, 409)
  if (error instanceof PlanError) return json({ error: error.message, code: 'invalid' }, 422)
  if (error instanceof KidsError) return json({ error: error.message, code: 'sheet' }, 409)
  if (error instanceof DbError) return json({ error: error.status === 404 || error.code === '42P01' ? 'The Kids Ministry tables are not in the database yet.' : 'The database could not be reached.', code: 'db' }, 503)
  const message = (error as Error)?.message ?? ''
  if (message.endsWith('(429)')) return json({ error: 'Google Sheets is busy. Retry in a minute.' }, 429)
  if (/federation|service account access/i.test(message)) return json({ error: 'Google sign-in for the service account failed. Check the deployment’s Google configuration.', code: 'access' }, 503)
  if (/\((401|403|404)\)$/.test(message)) return json({ error: 'The service account cannot open the Kids Ministry spreadsheet. Share it with the service account as an editor.', code: 'access' }, 503)
  if (/\(400\)$/.test(message)) return json({ error: 'Google Sheets refused the change. Nothing was saved.', code: 'refused' }, 502)
  if (/timeout|abort/i.test(message)) return json({ error: 'Google Sheets did not answer in time. Refresh before trying again.', code: 'timeout' }, 504)
  if (/^(The curriculum|The Tracker|Lesson \d+ appears)/.test(message)) return json({ error: message, code: 'shape' }, 502)
  return json({ error: 'The Kids Ministry spreadsheet could not be reached.' }, 502)
}
