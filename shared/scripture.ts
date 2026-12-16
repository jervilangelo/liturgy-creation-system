/**
 * ESV passage helpers shared by the browser and the /api/scripture endpoint.
 * Crossway's API conditions (api.esv.org): at most 500 verses (or half a book) per query
 * and per page, at most 500 verses held in any cache, the "(ESV)" mark and copyright with
 * every quotation, and a link to www.esv.org wherever the text is shown.
 */

export const ESV_VERSE_LIMIT = 500

export const ESV_COPYRIGHT =
  'Scripture quotations are from the ESV® Bible (The Holy Bible, English Standard Version®), © 2001 by Crossway, ' +
  'a publishing ministry of Good News Publishers. Used by permission. All rights reserved. The ESV text may not be ' +
  'quoted in any publication made available to the public by a Creative Commons license. The ESV may not be ' +
  'translated into any other language. Users may not copy or download more than 500 verses of the ESV Bible or more ' +
  'than one half of any book of the ESV Bible.'

export interface Passage {
  edition?: import('./editions.js').Edition
  copyright?: string
  fumsToken?: string
  /** The ESV's own normalized reference, e.g. "Hebrews 7". */
  canonical: string
  /** Text exactly as returned by the ESV API, with [n] verse markers and the "(ESV)" mark. */
  text: string
  verses: number
  /** True when the ESV returned less than was asked for (500-verse / half-book limit). */
  limited?: boolean
}

/**
 * Cleans a typed reference for the API: trims, collapses spaces, normalizes dashes.
 * Returns null for anything that cannot be a reference (empty, too long, odd characters).
 */
export function cleanReference(input: string): string | null {
  const q = input
    .normalize('NFKC')
    .replace(/[‐-―−]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
  if (!q || q.length > 120) return null
  if (!/^[\p{L}\d .,:;'-]+$/u.test(q)) return null
  if (!/\p{L}/u.test(q)) return null
  return q
}

/** Number of verses in ESV text (each verse starts with a [n] marker). */
export function countVerses(text: string): number {
  return (text.match(/\[\d+\]/g) ?? []).length
}

/**
 * Labels for the verse markers in order. The ESV text restarts at [1] in a new chapter, so
 * the first verse of each new chapter is labelled "2:1", starting from the canonical reference.
 */
export function verseLabels(text: string, canonical: string): string[] {
  let chapter = Number(/\p{L}\s+(\d+)/u.exec(canonical)?.[1] ?? 0)
  let previous = 0
  return [...text.matchAll(/\[(\d+)\]/g)].map((m) => {
    const verse = Number(m[1])
    const newChapter = verse <= previous && chapter > 0
    if (newChapter) chapter += 1
    previous = verse
    return newChapter ? `${chapter}:${verse}` : String(verse)
  })
}

/**
 * A small cache that never holds more than `limit` verses in total, evicting the oldest
 * passages first, and forgets entries after `ttlMs` so corrected text is picked up.
 */
export class VerseBoundedCache {
  private entries = new Map<string, { passage: Passage; until: number }>()
  private readonly limit: number
  private readonly ttlMs: number
  constructor(limit = ESV_VERSE_LIMIT, ttlMs = 6 * 60 * 60 * 1000) {
    this.limit = limit
    this.ttlMs = ttlMs
  }

  get(key: string): Passage | undefined {
    const e = this.entries.get(key)
    if (!e) return undefined
    if (e.until < Date.now()) {
      this.entries.delete(key)
      return undefined
    }
    // Refresh recency.
    this.entries.delete(key)
    this.entries.set(key, e)
    return e.passage
  }

  set(key: string, passage: Passage): void {
    if (passage.verses > this.limit) return
    this.entries.delete(key)
    this.entries.set(key, { passage, until: Date.now() + this.ttlMs })
    while (this.total() > this.limit) {
      const oldest = this.entries.keys().next().value as string
      this.entries.delete(oldest)
    }
  }

  total(): number {
    let n = 0
    for (const e of this.entries.values()) n += e.passage.verses
    return n
  }
}
