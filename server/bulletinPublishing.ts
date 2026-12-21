import { DESTINATIONS, type Destination } from '../shared/publishing.js'
import { isDriveId } from '../shared/chords.js'
import { API, DriveError, UPLOAD, driveFetch, isUploadSession, type DriveConfig } from './googleDrive.js'

/**
 * Replaces the content of the two public bulletin files in Google Drive, as "Manage versions →
 * Upload new version" does: a resumable files.update on the configured file ID. Never creates,
 * renames, moves or reshares a file, and never accepts a file ID from the browser.
 */
export const TARGET_FIELDS = 'id,name,mimeType,modifiedTime,size,headRevisionId,sha256Checksum,permissionIds,trashed,capabilities(canEdit)'

export interface DriveTarget {
  id: string
  name: string
  mimeType: string
  modifiedTime: string
  size?: string
  headRevisionId?: string
  sha256Checksum?: string
  permissionIds?: string[]
  trashed?: boolean
  capabilities?: { canEdit?: boolean }
}

/** The configured file ID for a destination, or null when the variable is missing or malformed. */
export function targetId(destination: Destination, env: NodeJS.ProcessEnv = process.env): string | null {
  const id = env[DESTINATIONS[destination].env]?.trim()
  return isDriveId(id) ? id : null
}

export async function inspectTarget(config: DriveConfig, id: string): Promise<DriveTarget> {
  const res = await driveFetch(config, `${API}/files/${encodeURIComponent(id)}?fields=${encodeURIComponent(TARGET_FIELDS)}&supportsAllDrives=true`)
  return (await res.json()) as DriveTarget
}

/** Why a target cannot take a new version, or null when it can. */
export function targetProblem(target: DriveTarget, destination: Destination): string | null {
  if (target.trashed) return 'trashed'
  if (target.mimeType !== DESTINATIONS[destination].mime) return 'wrongType'
  if (target.capabilities?.canEdit === false) return 'readOnly'
  return null
}

/**
 * Opens a resumable upload of new content for the existing file. The metadata body is empty, so
 * the name, parents and sharing stay exactly as they are; only the bytes become a new revision.
 */
export async function startReplace(config: DriveConfig, id: string, mime: string, size: number): Promise<string> {
  const res = await driveFetch(config, `${UPLOAD}/${encodeURIComponent(id)}?uploadType=resumable&supportsAllDrives=true&fields=${encodeURIComponent(TARGET_FIELDS)}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json; charset=UTF-8', 'x-upload-content-type': mime, 'x-upload-content-length': String(size) },
    body: '{}',
  })
  const session = res.headers.get('location')
  if (!session || !isUploadSession(session)) throw new DriveError(502, 'noSession')
  return session
}

export async function sendChunk(
  config: DriveConfig,
  session: string,
  range: { start: number; end: number; total: number },
  body: ArrayBuffer,
): Promise<{ next: number } | { file: DriveTarget }> {
  if (!isUploadSession(session)) throw new DriveError(400, 'badSession')
  const res = await driveFetch(config, session, { method: 'PUT', headers: { 'content-range': `bytes ${range.start}-${range.end}/${range.total}` }, body }, 60_000)
  if (res.status === 308) {
    const received = /bytes=0-(\d+)/.exec(res.headers.get('range') ?? '')
    return { next: received ? Number(received[1]) + 1 : 0 }
  }
  return { file: (await res.json()) as DriveTarget }
}

export interface Verification {
  ok: boolean
  problem?: string
  revisionId?: string
  modifiedTime?: string
  sharingUnchanged: boolean
}

/**
 * Reads the file back after the upload: same ID, the expected type, our exact bytes (SHA-256 as
 * Drive computed it, or the size when Drive gives no checksum) and the sharing it had before.
 */
export async function verifyReplacement(
  config: DriveConfig,
  expected: { id: string; mime: string; sha256: string; size: number; permissionIds: string[] | null },
): Promise<Verification> {
  const file = await inspectTarget(config, expected.id)
  const sharingUnchanged = !expected.permissionIds || [...(file.permissionIds ?? [])].sort().join() === [...expected.permissionIds].sort().join()
  const base = { revisionId: file.headRevisionId, modifiedTime: file.modifiedTime, sharingUnchanged }
  if (file.id !== expected.id) return { ok: false, problem: 'Google Drive returned a different file.', ...base }
  if (file.mimeType !== expected.mime) return { ok: false, problem: 'The file type in Google Drive changed.', ...base }
  if (file.sha256Checksum ? file.sha256Checksum !== expected.sha256 : Number(file.size) !== expected.size)
    return { ok: false, problem: 'Google Drive does not hold the uploaded content.', ...base }
  return { ok: true, ...base }
}

/* ---------------- Supabase, as the signed-in planning account (row-level security applies) ---------------- */

export class DbError extends Error {
  readonly status: number
  readonly code: string
  constructor(status: number, code = '') {
    super(`Database request failed (${status}${code ? ' ' + code : ''})`)
    this.status = status
    this.code = code
  }
}

export function db(request: Request, env: NodeJS.ProcessEnv = process.env) {
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').replace(/\/$/, '')
  const key = env.SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY || ''
  const auth = request.headers.get('authorization') ?? ''
  return async <T>(path: string, init: RequestInit = {}): Promise<T> => {
    const res = await fetch(`${url}/rest/v1/${path}`, {
      ...init,
      headers: { apikey: key, authorization: auth, 'content-type': 'application/json', ...init.headers },
      signal: AbortSignal.timeout(10_000),
    })
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { code?: string }
      throw new DbError(res.status, body.code)
    }
    const text = await res.text()
    return (text ? JSON.parse(text) : null) as T
  }
}

/** Today's date in Manila, where services are held. */
export function manilaToday(now = new Date()): string {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now)
  const get = (t: string) => p.find((x) => x.type === t)!.value
  return `${get('year')}-${get('month')}-${get('day')}`
}
