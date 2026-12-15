import type { LastSungRequest, LastSungResponse } from '../../shared/songs'
import { SONGLIST } from '../config/songList'
import { getAccessToken } from './auth'

/**
 * Asks the protected server endpoint to update Last Sung. Resolves only when the server
 * confirms it re-read the sheet and saw the new dates; anything else throws.
 */
export async function syncLastSung(request: LastSungRequest): Promise<LastSungResponse> {
  if (!SONGLIST.syncApiUrl) {
    throw new Error('Google Sheets updates need the secure server, which is not set up on this prototype yet.')
  }
  const token = await getAccessToken()
  if (!token) throw new Error('Sign in to update Google Sheets.')

  let res: Response
  try {
    res = await fetch(SONGLIST.syncApiUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify(request),
    })
  } catch {
    throw new Error('Could not reach the sync server. Check the connection.')
  }
  const body = (await res.json().catch(() => ({}))) as Partial<LastSungResponse> & { error?: string }
  if (!res.ok || body.verified !== true) {
    throw new Error(body.error ?? `Google Sheets did not confirm the update (${res.status}).`)
  }
  return body as LastSungResponse
}
