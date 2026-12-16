import { cleanReference, VerseBoundedCache, type Passage } from '../../shared/scripture'
import type { Edition } from '../../shared/editions'
import { supabase } from '../lib/supabase'
import { getAccessToken } from './auth'

/** The viewer needs the signed-in server endpoint, so it exists only on the production app. */
export const scriptureAvailable = !!supabase

const ENDPOINT = `${import.meta.env.BASE_URL}api/scripture`

// Session-only memory cache (never persisted), within Crossway's 500-verse limit.
const cache = new VerseBoundedCache()
const inFlight = new Map<string, Promise<Passage>>()

/** Fetches a passage once per reference; repeated opens of the same reference reuse it. */
export function fetchPassage(reference: string, edition: Edition = "ESV"): Promise<Passage> {
  const q = cleanReference(reference)
  if (!q) return Promise.reject(new Error('Enter a Scripture reference such as “John 1:1-18”.'))
  const key = edition+':'+q.toLowerCase()
  const cached = cache.get(key)
  if (cached) return Promise.resolve(cached)
  const pending = inFlight.get(key)
  if (pending) return pending

  const request = (async () => {
    const token = await getAccessToken()
    let res: Response
    try {
      res = await fetch(`${ENDPOINT}?${new URLSearchParams(edition==='ESV'?{q}:{q,edition})}`, {
        headers: token ? { authorization: `Bearer ${token}` } : {},
      })
    } catch {
      throw new Error('Could not reach the server. Check the connection and try again.')
    }
    const body = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(body.error ?? `Could not load the passage (${res.status}).`)
    const passage = body as Passage
    if(edition==='ESV')cache.set(key, passage)
    return passage
  })().finally(() => inFlight.delete(key))

  inFlight.set(key, request)
  return request
}
