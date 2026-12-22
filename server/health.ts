/*
 * ECCM Workspace
 * Copyright (c) 2026. All rights reserved.
 * Proprietary software intended for authorized internal use by ECC Manila. Unauthorized copying,
 * redistribution, scraping, automated data extraction, and commercial use are prohibited.
 */
import { editions } from '../shared/editions.js'
import { targetId } from './bulletinPublishing.js'
import { driveConfig, driveFetch } from './googleDrive.js'
import { googleAuth, googleToken } from './googleSheets.js'
import { recordHealth } from './monitor.js'

/**
 * Read-only connectivity checks for the System Health page. Each is one small request (metadata,
 * one verse, a health endpoint) with a timeout; none changes anything. A result says what was
 * observed at that moment, not that a provider is up. Results are recorded and cached briefly so
 * repeated clicks don't call providers again.
 */
export type HealthStatus = 'operational' | 'degraded' | 'unavailable' | 'not_configured'
export interface HealthResult {
  id: string
  name: string
  status: HealthStatus
  latency: number | null
  detail: string | null
  checkedAt: string
}

const SLOW_MS = 3000
const READONLY = 'https://www.googleapis.com/auth/spreadsheets.readonly'
let cache: { at: number; results: HealthResult[] } | null = null
let running: Promise<HealthResult[]> | null = null

async function probe(id: string, name: string, run: () => Promise<string | null | 'not_configured'>): Promise<HealthResult> {
  const start = performance.now()
  const checkedAt = new Date().toISOString()
  try {
    const out = await Promise.race([run(), new Promise<never>((_, reject) => setTimeout(() => reject(new Error('No answer within 8 seconds')), 8000))])
    if (out === 'not_configured') return { id, name, status: 'not_configured', latency: null, detail: 'Not configured on this server.', checkedAt }
    const latency = Math.round(performance.now() - start)
    return { id, name, status: latency > SLOW_MS ? 'degraded' : 'operational', latency, detail: out ?? (latency > SLOW_MS ? 'Slow response' : null), checkedAt }
  } catch (e) {
    return { id, name, status: 'unavailable', latency: Math.round(performance.now() - start), detail: (e as Error).message.slice(0, 200), checkedAt }
  }
}
const ok = (res: Response, what: string) => {
  if (!res.ok) throw new Error(`${what} answered ${res.status}`)
  return null
}

export async function runHealthChecks(request: Request, adminToken: string, env: NodeJS.ProcessEnv = process.env): Promise<HealthResult[]> {
  if (cache && Date.now() - cache.at < 60_000) return cache.results
  if (running) return running
  running = (async () => {
    const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL)?.replace(/\/$/, '')
    const key = env.SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY
    const google = googleAuth(request, env)
    const sheet = (id: string | undefined, what: string) => async () => {
      if (!id || !google) return 'not_configured' as const
      const token = await googleToken(google, READONLY)
      return ok(await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${id}?fields=properties(title)`, { headers: { authorization: `Bearer ${token}` } }), what)
    }
    const drive = (fileId: string | null | undefined, what: string) => async () => {
      const cfg = driveConfig(request, env)
      if (!cfg || !fileId) return 'not_configured' as const
      return ok(await driveFetch(cfg, `https://www.googleapis.com/drive/v3/files/${fileId}?fields=id&supportsAllDrives=true`, {}, 8000), what)
    }
    const rest = Object.entries(editions).find(([e]) => e !== 'ESV')?.[1] as { id: string } | undefined
    const results = await Promise.all([
      probe('supabase-auth', 'Supabase Authentication', async () => (!url || !key ? 'not_configured' : ok(await fetch(`${url}/auth/v1/health`, { headers: { apikey: key } }), 'Supabase Auth'))),
      probe('supabase-db', 'Supabase Database', async () => (!url || !key ? 'not_configured'
        : ok(await fetch(`${url}/rest/v1/workspace_admins?select=user_id&limit=1`, { headers: { apikey: key, authorization: `Bearer ${adminToken}` } }), 'Supabase Database'))),
      probe('sheets-songlist', 'Google Sheets — SongList', sheet(env.SONGLIST_SPREADSHEET_ID, 'SongList')),
      probe('sheets-planning', 'Google Sheets — Service Planning', sheet(env.MINISTRY_SCHEDULE_SPREADSHEET_ID, 'Service Planning')),
      probe('sheets-kids', 'Google Sheets — Kids Ministry', sheet(env.KIDS_MINISTRY_SPREADSHEET_ID, 'Kids Ministry workbook')),
      probe('drive-chords', 'Google Drive — Chords', drive(driveConfig(request, env)?.folderId, 'Chords folder')),
      probe('drive-bulletin', 'Google Drive — Bulletin Publishing', async () => {
        const website = targetId('website', env)
        const digital = targetId('digital', env)
        if (!website && !digital) return 'not_configured'
        for (const id of [website, digital].filter(Boolean)) {
          const r = await drive(id, 'Bulletin file')()
          if (r === 'not_configured') return r
        }
        return null
      }),
      probe('esv', 'ESV API', async () => {
        const k = env.ESV_API_KEY
        if (!k) return 'not_configured'
        return ok(await fetch('https://api.esv.org/v3/passage/text/?q=John+11:35&include-footnotes=false&include-headings=false', { headers: { authorization: `Token ${k}` } }), 'ESV API')
      }),
      probe('rest-bible', 'API.Bible', async () => {
        const k = env.REST_API_BIBLE?.trim()
        if (!k || !rest) return 'not_configured'
        return ok(await fetch(`https://rest.api.bible/v1/bibles/${rest.id}`, { headers: { 'api-key': k }, redirect: 'error' }), 'API.Bible')
      }),
      probe('app', 'ECCM Workspace application', async () => ok(await fetch(new URL('/robots.txt', request.url), { redirect: 'manual' }), 'Application')),
    ])
    await Promise.all(results.map((r) => recordHealth(r.id, r.status, r.latency, r.detail, 'manual', env)))
    cache = { at: Date.now(), results }
    return results
  })().finally(() => {
    running = null
  })
  return running
}

export function resetHealthCacheForTests() {
  cache = null
}
