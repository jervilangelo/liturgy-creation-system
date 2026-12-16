import { editions, passageId, type Edition } from '../shared/editions.js'
import { countVerses } from '../shared/scripture.js'
import { json } from './auth.js'

export async function restPassage(q: string, edition: Exclude<Edition, 'ESV'>) {
  const target = passageId(q)
  if (!target)
    return json({ error: 'Choose one of the 66 books and a chapter or verse range, such as John 3:16–18.' }, 400)
  const key = process.env.REST_API_BIBLE?.trim()
  if (!key) return json({ error: 'API.Bible is not configured.' }, 503)
  const args = new URLSearchParams({
    'content-type': 'text',
    'include-titles': 'true',
    'include-verse-numbers': 'true',
    'include-notes': 'false',
    'include-chapter-numbers': 'false',
  })
  const url = 'https://rest.api.bible/v1/bibles/' + editions[edition].id + '/passages/' + target.id + '?' + args
  try {
    const response = await fetch(url, {
      headers: { 'api-key': key },
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    })
    if (response.status === 429)
      return json({ error: 'API.Bible request limit reached. Please retry later.' }, 429)
    if ([400, 404, 422].includes(response.status))
      return json({ error: 'Passage unavailable in ' + edition + '. Check the chapter and verse numbers.' }, 404)
    if (!response.ok) throw new Error()
    const { data, meta } = await response.json()
    if (
      typeof data?.content !== 'string' ||
      !data.copyright ||
      !meta?.fumsToken ||
      !data.id?.startsWith(target.code + '.' + target.chapter + '.')
    )
      throw new Error()
    const verses = countVerses(data.content)
    if (!verses || verses > 500) return json({ error: 'Try a shorter selection or check the verse numbers.' }, 422)
    return json({
      canonical: target.reference,
      text: data.content,
      edition,
      copyright: data.copyright,
      fumsToken: meta.fumsToken,
      verses,
      limited: target.id.split('.').length > 2 && data.id !== target.id,
    })
  } catch {
    return json(
      { error: 'Could not open ' + edition + ' through API.Bible. Retry or choose another edition.' },
      502,
    )
  }
}
