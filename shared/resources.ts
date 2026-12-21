/**
 * Resources: a curated, read-only directory of external ministry links. The links themselves
 * are internal ministry information, so they never live in this repository or the browser
 * bundle: the server reads them from the RESOURCES_DIRECTORY environment variable (a JSON
 * array of ResourceEntry) and gives them only to the signed-in planning account.
 */

export const RESOURCE_KINDS = ['sheets', 'docs', 'drive', 'meet', 'canva', 'website'] as const
export type ResourceKind = (typeof RESOURCE_KINDS)[number]

/** Category order on the page. An entry's category must be one of these. */
export const RESOURCE_CATEGORIES = ['Service Planning', 'Worship & Music', 'Kids Ministry', 'Media & Publications', 'Church Website'] as const
export type ResourceCategory = (typeof RESOURCE_CATEGORIES)[number]

export const KIND_LABEL: Record<ResourceKind, string> = {
  sheets: 'Google Sheets',
  docs: 'Google Docs',
  drive: 'Google Drive',
  meet: 'Google Meet',
  canva: 'Canva',
  website: 'Website',
}

export interface ResourceEntry {
  /** Stable, unique, lowercase-hyphenated identifier, such as "kids-schedule". */
  id: string
  title: string
  description: string
  category: ResourceCategory
  kind: ResourceKind
  url: string
}

/** Hosts each kind may link to; anything else is refused so a typo can't send people elsewhere. */
const HOSTS: Record<ResourceKind, RegExp> = {
  sheets: /^docs\.google\.com$/,
  docs: /^docs\.google\.com$/,
  drive: /^drive\.google\.com$/,
  meet: /^meet\.google\.com$/,
  canva: /^(www\.)?canva\.com$/,
  website: /^[a-z0-9.-]+\.[a-z]{2,}$/,
}

/** Click-tracking parameters added by social apps and campaigns. Functional ones (gid, usp) stay. */
const TRACKING = /^(fbclid|gclid|dclid|msclkid|igshid|mc_eid|mc_cid|_hsenc|_hsmi|utm_[a-z_]+)$/i

/** Drops tracking parameters, keeping the path, functional parameters and the #anchor as given. */
export function cleanResourceUrl(raw: string): string {
  const url = new URL(raw)
  for (const key of [...url.searchParams.keys()]) if (TRACKING.test(key)) url.searchParams.delete(key)
  return url.toString()
}

export class DirectoryError extends Error {}

/** Parses and validates RESOURCES_DIRECTORY. Throws DirectoryError with the first problem found. */
export function parseDirectory(raw: string | undefined): ResourceEntry[] {
  if (!raw?.trim()) throw new DirectoryError('The resource directory is not set up on this server.')
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    throw new DirectoryError('The resource directory is not valid JSON.')
  }
  if (!Array.isArray(data)) throw new DirectoryError('The resource directory must be a list.')
  const seen = new Set<string>()
  const urls = new Set<string>()
  return data.map((item, i): ResourceEntry => {
    const at = `Resource ${i + 1}`
    if (!item || typeof item !== 'object') throw new DirectoryError(`${at} is not an object.`)
    const { id, title, description, category, kind, url } = item as Record<string, unknown>
    if (typeof id !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) throw new DirectoryError(`${at} needs an id such as "kids-schedule".`)
    if (seen.has(id)) throw new DirectoryError(`${at} repeats the id "${id}".`)
    seen.add(id)
    if (typeof title !== 'string' || !title.trim() || title.length > 120) throw new DirectoryError(`${at} needs a title.`)
    if (typeof description !== 'string' || description.length > 300) throw new DirectoryError(`${at} needs a short description.`)
    if (!RESOURCE_CATEGORIES.includes(category as ResourceCategory)) throw new DirectoryError(`${at} has an unknown category.`)
    if (!RESOURCE_KINDS.includes(kind as ResourceKind)) throw new DirectoryError(`${at} has an unknown type.`)
    if (typeof url !== 'string') throw new DirectoryError(`${at} needs a URL.`)
    let parsed: URL
    try {
      parsed = new URL(url)
    } catch {
      throw new DirectoryError(`${at} has an invalid URL.`)
    }
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) throw new DirectoryError(`${at} must use an https:// link.`)
    if (!HOSTS[kind as ResourceKind].test(parsed.hostname)) throw new DirectoryError(`${at} links to ${parsed.hostname}, which doesn't match its type.`)
    const clean = cleanResourceUrl(url)
    if (urls.has(clean)) throw new DirectoryError(`${at} repeats another resource's link.`)
    urls.add(clean)
    return { id, title: title.trim(), description: description.trim(), category: category as ResourceCategory, kind: kind as ResourceKind, url: clean }
  })
}

/** Search by title, description, category and type, all words in any order. */
export function matchesResource(r: ResourceEntry, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return true
  const text = `${r.title} ${r.description} ${r.category} ${KIND_LABEL[r.kind]} ${r.kind}`.toLowerCase()
  return words.every((w) => text.includes(w))
}
