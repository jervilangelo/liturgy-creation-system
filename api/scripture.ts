import { authorize, json } from '../server/auth.js'
import { rateLimit } from '../server/rateLimit.js'
import { cleanReference, countVerses, ESV_VERSE_LIMIT, VerseBoundedCache, type Passage } from '../shared/scripture.js'

import { isEdition } from '../shared/editions.js'
import { restPassage } from '../server/restBible.js'

const ESV = 'https://api.esv.org/v3/passage/text/'

// Text options: verse numbers, headings and paragraph/poetry layout as the ESV prints them;
// no footnotes; the short "(ESV)" mark Crossway asks to keep with every quotation.
const OPTIONS = {
  'include-passage-references': 'false',
  'include-verse-numbers': 'true',
  'include-first-verse-numbers': 'true',
  'include-footnotes': 'false',
  'include-footnote-body': 'false',
  'include-headings': 'true',
  'include-short-copyright': 'true',
  'include-copyright': 'false',
  'include-passage-horizontal-lines': 'false',
  'include-heading-horizontal-lines': 'false',
  'include-selahs': 'true',
  'indent-using': 'space',
  'indent-paragraphs': '2',
  'indent-poetry': 'true',
  'indent-poetry-lines': '4',
  'line-length': '0',
}

/** Server-side cache, within Crossway's limit of 500 stored verses. */
const cache = new VerseBoundedCache()

/**
 * GET /api/scripture?q=Hebrews%207 — the ESV text of a passage. Signed-in planning account
 * only; the ESV token stays on the server (ESV_API_KEY).
 */
export async function GET(request: Request): Promise<Response> {
  const throttle = rateLimit(request, 'scripture', 30)
  if (!throttle.ok) {
    return json({ error: 'Too many passage requests. Wait a moment and try again.' }, 429, { 'retry-after': String(throttle.retryAfter) })
  }
  const auth = await authorize(request)
  if (!auth.ok) return json({ error: auth.error }, auth.status)

  const raw = new URL(request.url).searchParams.get('q') ?? ''
  const q = cleanReference(raw)
  if (!q) return json({ error: 'Enter a Scripture reference such as “John 1:1-18”.' }, 400)

  const edition=new URL(request.url).searchParams.get('edition')??'ESV'
  if(!isEdition(edition))return json({error:'Unknown Bible edition.'},400)
  // ABS KJVA territorial exclusions from the account's edition notice.
  const country=request.headers.get('x-vercel-ip-country')?.toUpperCase()
  if(edition==='KJV' && country && 'GB IM JE GG AI BM IO VG KY FK GI MS PN SH GS TC'.split(' ').includes(country))
    return json({error:'This American KJV edition is unavailable in your territory. Choose another translation.'},403)
  if(edition!=='ESV')return restPassage(q,edition)
  const key = process.env.ESV_API_KEY
  if (!key) return json({ error: 'The Bible passage viewer is not set up yet (the ESV API key is missing).' }, 503)

  const cacheKey = q.toLowerCase()
  const hit = cache.get(cacheKey)
  if (hit) return json(hit)

  let res: Response
  try {
    res = await fetch(`${ESV}?${new URLSearchParams({ q, ...OPTIONS })}`, {
      headers: { authorization: `Token ${key}` },
      signal: AbortSignal.timeout(10_000),
    })
  } catch {
    return json({ error: 'Could not reach the ESV Bible service. Check the connection and try again.' }, 502)
  }
  if (res.status === 429) {
    return json({ error: 'The ESV Bible service is busy (request limit reached). Try again in a minute.' }, 429, {
      'retry-after': res.headers.get('retry-after') ?? '60',
    })
  }
  if (res.status === 401 || res.status === 403) {
    return json({ error: 'The Bible passage viewer is not set up correctly (the ESV API key was refused).' }, 503)
  }
  if (!res.ok) return json({ error: `The ESV Bible service responded with an error (${res.status}).` }, 502)

  const body = (await res.json().catch(() => null)) as { canonical?: string; passages?: string[] } | null
  const text = body?.passages?.join('\n\n').trim() ?? ''
  if (!body?.canonical || !text) {
    return json({ error: `No passage matches “${q}”. Check the book name, chapter and verses.` }, 404)
  }
  const passage: Passage = { canonical: body.canonical, text, verses: countVerses(text) }
  // The ESV returns at most 500 verses or half a book. When it shortened the request, say so.
  const lastNumber = (s: string) => Number(s.match(/(\d+)\D*$/)?.[1] ?? 0)
  const limited = passage.verses >= ESV_VERSE_LIMIT || lastNumber(body.canonical) < lastNumber(q)
  const result: Passage = { ...passage, limited }
  cache.set(cacheKey, result)
  return json(result)
}
