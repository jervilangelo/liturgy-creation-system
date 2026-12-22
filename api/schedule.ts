import { authorize, json } from '../server/auth.js'
import { rateLimit } from '../server/rateLimit.js'
import { sheetsConfig } from '../server/googleSheets.js'
import { serial, ScheduleError, type SavedService } from '../server/schedule.js'
import { syncSchedule } from '../server/scheduleSync.js'
import { tracked } from '../server/monitor.js'

const live = '1pGMB56vRIrTdW-KWqIaPB2qwXPGACzRFkwXmgWx9Qmo'

/** Recorded for the Admin Console's Synchronization Activity. */
export const POST = tracked({ operation: 'Schedule synchronization', source: 'Liturgy Planning', destination: 'Service Planning (Google Sheets)' }, handlePOST)

async function handlePOST(request: Request) {
  const limit = rateLimit(request, 'schedule', 12)
  if (!limit.ok) return json({ error: 'Retry in a minute.' }, 429)
  const auth = await authorize(request)
  if (!auth.ok) return json({ error: auth.error }, auth.status)
  const invalid = () => json({ error: 'Invalid saved liturgy reference.' }, 400)
  if (Number(request.headers.get('content-length')) > 512) return invalid()
  const body = await request.text()
  if (body.length > 512) return invalid()
  let date: string, version: number
  try {
    const input = JSON.parse(body)
    if (
      Object.keys(input).length !== 2 ||
      typeof input.serviceDate !== 'string' ||
      !Number.isSafeInteger(input.version) ||
      input.version < 1
    )
      return invalid()
    date = input.serviceDate
    version = input.version
    serial(date)
  } catch {
    return invalid()
  }
  const env = process.env
  const id = env.MINISTRY_SCHEDULE_SPREADSHEET_ID
  if (
    !id ||
    !/^[-\w]{20,120}$/.test(id) ||
    id === env.SONGLIST_SPREADSHEET_ID ||
    (env.VERCEL_ENV === 'production') !== (id === live)
  ) {
    return json({ error: 'Check schedule workbook configuration.' }, 503)
  }
  const config = sheetsConfig(request, env, id)
  if (!config) return json({ error: 'Schedule access is not configured.' }, 503)
  // Use the caller's JWT and existing RLS. The browser never supplies cell contents.
  const latest = async () => {
    const url = new URL('/rest/v1/liturgies', env.SUPABASE_URL || env.VITE_SUPABASE_URL)
    url.searchParams.set('service_date', 'eq.' + date)
    url.searchParams.set('select', 'service_date,version,template_id,assignments,passages,songs')
    const response = await fetch(url, {
      headers: {
        apikey: (env.SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY)!,
        authorization: request.headers.get('authorization')!,
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    })
    if (!response.ok) throw new ScheduleError('Could not check the saved liturgy.')
    const rows = (await response.json()) as SavedService[]
    if (rows.length !== 1 || rows[0].service_date !== date || !Number.isSafeInteger(rows[0].version))
      throw new ScheduleError('Saved liturgy unavailable.')
    return rows[0]
  }
  try {
    const confirmed = await syncSchedule(config, latest, version)
    return json({ verified: true, version: confirmed })
  } catch (error) {
    if (error instanceof ScheduleError) return json({ error: error.message }, 409)
    const message = (error as Error).message
    if (message.endsWith('(429)')) return json({ error: 'Sheets is busy. Retry in a minute.' }, 429)
    if (/\((403|404)\)$/.test(message)) return json({ error: 'Check schedule workbook access.' }, 503)
    return json({ error: 'Schedule update could not be confirmed.' }, 502)
  }
}
