import { CHORD_TYPES, MAX_CHORD_PDF, chordKey, isDriveId, type ChordFile } from '../shared/chords.js'
import { googleAuth, googleToken, type GoogleAuth } from './googleSheets.js'

/**
 * Minimal Google Drive API v3 client for the shared chord folder. Credentials and tokens stay
 * on the server; the browser only sees file metadata, file bytes and an upload session URL.
 *
 * Two identities are supported:
 * - OAuth 2.0 refresh token of the folder owner (GOOGLE_DRIVE_*). Needed to create files in a
 *   folder in someone's My Drive: Google gives service accounts no storage quota there.
 * - The existing service account, when the folder is shared with it. Reads and replacements
 *   work; new uploads work only if the folder is in a shared drive.
 */
export const CHORD_FOLDER_ID = '124i25uF3bwmAB_6yBJ_Z_ayBfzhoy4-t'
const SCOPE = 'https://www.googleapis.com/auth/drive'
export const API = 'https://www.googleapis.com/drive/v3'
export const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files'
const FOLDER = 'application/vnd.google-apps.folder'
const FILE_FIELDS = 'id,name,mimeType,createdTime,modifiedTime,size,parents,trashed'

type OAuth = { kind: 'oauth'; clientId: string; clientSecret: string; refreshToken: string }
export interface DriveConfig {
  auth: GoogleAuth | OAuth
  folderId: string
}

export class DriveError extends Error {
  readonly status: number
  readonly reason: string
  constructor(status: number, reason = '') {
    super(`Google Drive request failed (${status}${reason ? ' ' + reason : ''})`)
    this.status = status
    this.reason = reason
  }
}

export function driveConfig(request?: Request, env: NodeJS.ProcessEnv = process.env): DriveConfig | null {
  const folderId = env.CHORDS_DRIVE_FOLDER_ID || CHORD_FOLDER_ID
  if (!isDriveId(folderId)) return null
  const { GOOGLE_DRIVE_CLIENT_ID: clientId, GOOGLE_DRIVE_CLIENT_SECRET: clientSecret, GOOGLE_DRIVE_REFRESH_TOKEN: refreshToken } = env
  if (clientId && clientSecret && refreshToken) return { auth: { kind: 'oauth', clientId, clientSecret, refreshToken }, folderId }
  const auth = googleAuth(request, env)
  return auth && { auth, folderId }
}

let oauthToken: { token: string; expires: number; who: string } | null = null

async function token(auth: DriveConfig['auth']): Promise<string> {
  if (auth.kind !== 'oauth') return googleToken(auth, SCOPE)
  if (oauthToken?.who === auth.refreshToken && oauthToken.expires > Date.now() + 60_000) return oauthToken.token
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: auth.clientId,
      client_secret: auth.clientSecret,
      refresh_token: auth.refreshToken,
    }),
    signal: AbortSignal.timeout(10_000),
  })
  if (!res.ok) {
    oauthToken = null
    // invalid_grant: the refresh token was revoked or expired; it has to be issued again.
    const body = (await res.json().catch(() => ({}))) as { error?: string }
    throw new DriveError(res.status === 400 || res.status === 401 ? 401 : res.status, body.error ?? 'authorization')
  }
  const data = (await res.json()) as { access_token: string; expires_in: number }
  oauthToken = { token: data.access_token, expires: Date.now() + data.expires_in * 1000, who: auth.refreshToken }
  return data.access_token
}

export async function driveFetch(config: DriveConfig, url: string, init: RequestInit = {}, timeout = 20_000): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: { ...init.headers, authorization: `Bearer ${await token(config.auth)}` },
    signal: AbortSignal.timeout(timeout),
  })
  if (res.ok || res.status === 308) return res
  const body = (await res.json().catch(() => ({}))) as { error?: { errors?: { reason?: string }[] } }
  throw new DriveError(res.status, body.error?.errors?.[0]?.reason)
}

const quoteQuery = (id: string) => `'${id.replace(/['\\]/g, '\\$&')}'`

interface DriveItem {
  id: string
  name: string
  mimeType: string
  createdTime: string
  modifiedTime: string
  size?: string
  parents?: string[]
  trashed?: boolean
}

const toChordFile = (item: DriveItem, folder: string): ChordFile => ({
  id: item.id,
  name: item.name,
  mimeType: item.mimeType,
  createdTime: item.createdTime,
  modifiedTime: item.modifiedTime,
  size: item.size ? Number(item.size) : null,
  folder,
})

/** Every chord file in the folder and its subfolders, following every result page. */
export async function listChordFiles(config: DriveConfig): Promise<ChordFile[]> {
  const files: ChordFile[] = []
  const queue: { id: string; path: string }[] = [{ id: config.folderId, path: '' }]
  const seen = new Set([config.folderId])
  for (let folders = 0; queue.length; folders++) {
    if (folders >= 200) throw new DriveError(507, 'tooManyFolders')
    const { id, path } = queue.shift()!
    let pageToken = ''
    for (let page = 0; ; page++) {
      if (page >= 50) throw new DriveError(507, 'tooManyFiles')
      const params = new URLSearchParams({
        q: `${quoteQuery(id)} in parents and trashed = false`,
        fields: `nextPageToken,files(${FILE_FIELDS})`,
        pageSize: '1000',
        supportsAllDrives: 'true',
        includeItemsFromAllDrives: 'true',
        ...(pageToken && { pageToken }),
      })
      const data = (await (await driveFetch(config, `${API}/files?${params}`)).json()) as {
        files?: DriveItem[]
        nextPageToken?: string
      }
      for (const item of data.files ?? []) {
        if (item.mimeType === FOLDER) {
          if (!seen.has(item.id)) {
            seen.add(item.id)
            queue.push({ id: item.id, path: path ? path + ' / ' + item.name : item.name })
          }
        } else if ((CHORD_TYPES as readonly string[]).includes(item.mimeType)) files.push(toChordFile(item, path))
      }
      if (!data.nextPageToken) break
      pageToken = data.nextPageToken
    }
  }
  return files
}

let listing: { folderId: string; files: ChordFile[]; at: number } | null = null

/** The folder listing, reused for 30 seconds per server instance unless fresh is asked for. */
export async function chordFiles(config: DriveConfig, fresh = false): Promise<{ files: ChordFile[]; at: number }> {
  if (!fresh && listing?.folderId === config.folderId && listing.at > Date.now() - 30_000) return listing
  const files = await listChordFiles(config)
  listing = { folderId: config.folderId, files, at: Date.now() }
  return listing
}

/** Only files inside the chord folder are served, so a file ID cannot reach other Drive content. */
async function folderFile(config: DriveConfig, id: string): Promise<ChordFile> {
  const find = (l: { files: ChordFile[] }) => l.files.find((f) => f.id === id)
  const file = find(await chordFiles(config)) ?? find(await chordFiles(config, true))
  if (!file) throw new DriveError(404, 'notInFolder')
  return file
}

export async function openChordFile(config: DriveConfig, id: string): Promise<{ file: ChordFile; body: ReadableStream<Uint8Array> }> {
  const file = await folderFile(config, id)
  if (file.size !== null && file.size > 40 * 1024 * 1024) throw new DriveError(413, 'tooLarge')
  const res = await driveFetch(config, `${API}/files/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`, {}, 60_000)
  if (!res.body) throw new DriveError(502, 'emptyBody')
  return { file, body: res.body }
}

/** Upload sessions are only ever Google's own resumable upload URLs. */
export function isUploadSession(url: string): boolean {
  try {
    const u = new URL(url)
    return (
      u.protocol === 'https:' &&
      u.hostname === 'www.googleapis.com' &&
      /^\/upload\/drive\/v3\/files(\/[-\w]+)?$/.test(u.pathname) &&
      u.searchParams.get('uploadType') === 'resumable' &&
      !!u.searchParams.get('upload_id')
    )
  } catch {
    return false
  }
}

export class DuplicateChordError extends Error {
  readonly file: ChordFile
  constructor(file: ChordFile) {
    super('A PDF with this name is already in the chord folder.')
    this.file = file
  }
}

/**
 * Opens a resumable upload of a PDF named after the song. A new file goes into the chord
 * folder; a replacement updates the existing PDF in place, so its link, sharing and
 * version history stay intact.
 */
export async function startChordUpload(
  config: DriveConfig,
  input: { title: string; size: number; replace: string | null },
): Promise<string> {
  const name = input.title.replace(/[\p{Cc}/\\]+/gu, ' ').replace(/\s+/g, ' ').trim() + '.pdf'
  const { files } = await chordFiles(config, true)
  if (input.replace) {
    const target = files.find((f) => f.id === input.replace)
    if (!target) throw new DriveError(404, 'notInFolder')
    if (target.mimeType !== 'application/pdf') throw new DriveError(409, 'notPdf')
  } else {
    const twin = files.find((f) => f.mimeType === 'application/pdf' && chordKey(f.name) === chordKey(name))
    if (twin) throw new DuplicateChordError(twin)
  }
  const url = input.replace
    ? `${UPLOAD}/${encodeURIComponent(input.replace)}?uploadType=resumable&supportsAllDrives=true&fields=${FILE_FIELDS}`
    : `${UPLOAD}?uploadType=resumable&supportsAllDrives=true&fields=${FILE_FIELDS}`
  const res = await driveFetch(config, url, {
    method: input.replace ? 'PATCH' : 'POST',
    headers: {
      'content-type': 'application/json; charset=UTF-8',
      'x-upload-content-type': 'application/pdf',
      'x-upload-content-length': String(input.size),
    },
    body: JSON.stringify(input.replace ? { name, mimeType: 'application/pdf' } : { name, mimeType: 'application/pdf', parents: [config.folderId] }),
  })
  const session = res.headers.get('location')
  if (!session || !isUploadSession(session)) throw new DriveError(502, 'noSession')
  return session
}

/** Sends one chunk. Returns the next byte expected, or the finished file once Drive has it all. */
export async function sendChordChunk(
  config: DriveConfig,
  session: string,
  range: { start: number; end: number; total: number },
  body: ArrayBuffer,
): Promise<{ next: number } | { file: ChordFile }> {
  if (!isUploadSession(session)) throw new DriveError(400, 'badSession')
  const res = await driveFetch(
    config,
    session,
    {
      method: 'PUT',
      headers: { 'content-range': `bytes ${range.start}-${range.end}/${range.total}` },
      body,
    },
    60_000,
  )
  if (res.status === 308) {
    const received = /bytes=0-(\d+)/.exec(res.headers.get('range') ?? '')
    return { next: received ? Number(received[1]) + 1 : 0 }
  }
  const item = (await res.json()) as DriveItem
  if (item.mimeType !== 'application/pdf' || Number(item.size) > MAX_CHORD_PDF) throw new DriveError(415, 'notPdf')
  const { files } = await chordFiles(config, true)
  const file = files.find((f) => f.id === item.id)
  if (!file) throw new DriveError(409, 'notInFolder')
  return { file }
}
