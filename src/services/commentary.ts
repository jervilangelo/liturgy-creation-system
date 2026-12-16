import { chapterOf, codes, expandReference } from '../utils/bible'

export const sources = {
  henry: {
    author: 'Matthew Henry',
    title: 'Bible Commentary',
    edition: 'HelloAO · 65 books, incomplete coverage',
    url: 'https://bible.helloao.org/api/c/matthew-henry/books.json',
  },
  spurgeon: {
    author: 'Charles Spurgeon',
    title: 'The Treasury of David',
    edition: 'Vol. 1 · Expositions on Psalms 1–26',
    url: 'https://www.gutenberg.org/ebooks/79723',
  },
}
export type Source = keyof typeof sources
export type Selection = { source: Source; ref: string }
export type Section = { title: string; text: string; verse?: number }
export type Commentary = Selection & { sections: Section[]; citation: string }
type Entry = { type: string; number: number; content: unknown[] }
export function henrySections(chapter: { introduction?: string; content: Entry[] }) {
  const sections: Section[] = []
  if (typeof chapter.introduction === 'string' && chapter.introduction)
    sections.push({ title: 'Introduction', text: chapter.introduction })
  for (const item of chapter.content) {
    if (item.type !== 'verse') continue
    if (!item.content.every((p) => typeof p === 'string')) throw Error()
    const text = item.content.join('\n\n')
    if (text.trim()) sections.push({ title: 'From verse ' + item.number, verse: item.number, text })
  }
  return sections
}

async function load(source: Source, code: string, chapter: number): Promise<Section[]> {
  const spurgeon = source === 'spurgeon'
  if (spurgeon ? code !== 'PSA' || chapter > 26 : code === 'SNG') return []
  const url = spurgeon
    ? import.meta.env.BASE_URL + 'commentary/spurgeon/' + chapter + '.txt'
    : 'https://bible.helloao.org/api/c/matthew-henry/' + code + '/' + chapter + '.json'
  const res = await fetch(url, {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(12000),
  })
  if (res.status === 404) return []
  if (!res.ok) throw Error()
  if (spurgeon) {
    const text = await res.text()
    if (!text.trim() || /^\s*</.test(text)) throw Error()
    return [{ title: 'Exposition', text: text.replace(/([^\n])\n(?=\S)/g, '$1 ') }]
  }
  const data = await res.json()
  if (data.book.id !== code || data.chapter.number !== chapter || data.commentary.id !== 'matthew-henry')
    throw Error()
  return henrySections(data.chapter)
}

const cache = new Map<string, Promise<Section[]>>()
export async function commentary({ source, ref }: Selection): Promise<Commentary> {
  const current = chapterOf(expandReference(ref))
  if (!current) throw Error()
  const code = codes[current.index]
  const key = source + code + current.chapter
  let result = cache.get(key)
  if (!result) {
    if (cache.size >= 6) cache.delete(cache.keys().next().value!)
    result = load(source, code, current.chapter).catch((e) => {
      cache.delete(key)
      throw e
    })
    cache.set(key, result)
  }
  const s = sources[source]
  const chapter = current.name + ' ' + current.chapter
  return {
    source,
    ref: chapter,
    sections: await result,
    citation: [s.author, s.title, chapter, s.edition, s.url].join(' · '),
  }
}
