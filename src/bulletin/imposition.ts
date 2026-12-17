import { pageNumbers, uid, type BulletinDoc, type Page, type TextElement } from './model'

/** A printed sheet side: two panels, left and right. `null` is a blank panel. */
export interface Spread {
  left: Page | null
  right: Page | null
}

/**
 * Saddle-stitch imposition from reading order. For n pages (n a multiple of four) side s holds
 * (n-1-s, s) when s is even and (s, n-1-s) when odd: for the twelve-panel Ordinary Sunday booklet
 * that is back|front, 1|10, 9|2, 3|8, 7|4, 5|6, exactly the reference PDF. Blank panels fill to
 * a multiple of four just before the back cover; nothing meaningful is moved.
 */
export function impose(doc: BulletinDoc): Spread[] {
  if (doc.imposition === 'two-up') return doc.pages.map((p) => ({ left: p, right: p }))
  const pages: (Page | null)[] = [...doc.pages]
  const back = pages.at(-1)?.role === 'back' ? pages.pop()! : null
  while ((pages.length + (back ? 1 : 0)) % 4) pages.push(null)
  if (back) pages.push(back)
  const n = pages.length
  return Array.from({ length: n / 2 }, (_, s) => (s % 2 === 0 ? { left: pages[n - 1 - s], right: pages[s] } : { left: pages[s], right: pages[n - 1 - s] }))
}

/** Natural reading spreads: front alone, then facing pages, then back alone. */
export function readingSpreads(doc: BulletinDoc): Spread[] {
  if (doc.imposition === 'two-up') return doc.pages.map((p) => ({ left: p, right: null }))
  const [front, ...rest] = doc.pages
  const back = rest.at(-1)?.role === 'back' ? rest.pop()! : null
  const out: Spread[] = [{ left: null, right: front }]
  for (let i = 0; i < rest.length; i += 2) out.push({ left: rest[i], right: rest[i + 1] ?? null })
  if (back) out.push({ left: back, right: null })
  return out
}

export interface BookletInfo {
  logical: number
  numbered: number
  imposedPages: number
  sheets: number
  blanksNeeded: number
}
export function bookletInfo(doc: BulletinDoc): BookletInfo {
  const logical = doc.pages.length
  if (doc.imposition === 'two-up') return { logical, numbered: 0, imposedPages: logical, sheets: logical, blanksNeeded: 0 }
  const blanksNeeded = (4 - (logical % 4)) % 4
  const total = logical + blanksNeeded
  return { logical, numbered: doc.pages.filter((p) => p.role === 'interior').length, imposedPages: total / 2, sheets: total / 4, blanksNeeded }
}

/** Adds the blank pages a folded booklet needs, just before the back cover. */
export function padBooklet(doc: BulletinDoc): BulletinDoc {
  const { blanksNeeded } = bookletInfo(doc)
  if (!blanksNeeded) return doc
  const pages = [...doc.pages]
  const at = pages.at(-1)?.role === 'back' ? pages.length - 1 : pages.length
  const blanks = Array.from({ length: blanksNeeded }, (): Page => ({ id: uid('p'), role: 'interior', numbered: true, name: 'Blank page', elements: [] }))
  pages.splice(at, 0, ...blanks)
  return { ...doc, pages }
}

/** Where content lives now: 'song1' → interior page number. The Doxology shares the response page. */
export function contentPages(doc: BulletinDoc): Map<string, number> {
  const numbers = pageNumbers(doc)
  const out = new Map<string, number>()
  for (const p of doc.pages) if (p.content && numbers.has(p.id) && !out.has(p.content)) out.set(p.content, numbers.get(p.id)!)
  if (out.has('song7')) out.set('doxology', out.get('song7')!)
  return out
}

/** Page references follow their content unless someone typed their own. */
export function resolvePageRef(e: TextElement, where: Map<string, number>): TextElement {
  if (!e.bind?.key.startsWith('pageref:') || e.bind.overridden) return e
  const n = where.get(e.bind.key.slice(8))
  return { ...e, paragraphs: [{ runs: [{ text: n ? String(n) : '' }] }] }
}
