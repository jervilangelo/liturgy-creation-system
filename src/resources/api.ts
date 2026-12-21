import type { ResourceEntry } from '../../shared/resources'
import { getAccessToken } from '../services/auth'

/** One request per page load, shared by Resources and the Kids Ministry notice; a failure can be retried. */
let pending: Promise<ResourceEntry[]> | null = null

export function loadResources(retry = false): Promise<ResourceEntry[]> {
  if (!pending || retry) {
    const request = (async () => {
      const token = await getAccessToken()
      if (!token) throw new Error('Sign in to continue.')
      const res = await fetch(`${import.meta.env.BASE_URL}api/resources`, { headers: { authorization: `Bearer ${token}` } }).catch(() => null)
      if (!res) throw new Error('Could not reach ECCM Workspace. Check your connection and try again.')
      const body = (await res.json().catch(() => ({}))) as { resources?: ResourceEntry[]; error?: string }
      if (!res.ok || !body.resources) throw new Error(body.error ?? 'Could not load resources.')
      return body.resources
    })()
    pending = request
    request.catch(() => {
      if (pending === request) pending = null
    })
  }
  return pending
}
