import { lyricsParagraphs, scriptureParagraphs } from './content'
import { plain, textOf, type BulletinDoc, type Element, type Para, type TextElement } from './model'
import type { BulletinContent } from './templates'

/** What a linked field should read now, from freshly gathered liturgy content. */
export function boundValue(key: string, c: BulletinContent): { text: string; paragraphs: Para[] } | null {
  const [kind, slot] = key.includes(':') ? key.split(':') : [key, '']
  const song = slot ? c.songs[slot] : undefined
  const one = (text: string) => ({ text, paragraphs: plain(text) })
  switch (kind) {
    case 'pageref':
      return null
    case 'serviceDate':
      return one(`The Lord’s Day, ${c.dateText}`)
    case 'title':
      return one(song?.title ?? c.values[slot] ?? '')
    case 'attribution':
      return one(song?.attribution ?? '')
    case 'lyrics':
      return { text: song?.lyrics ?? '', paragraphs: lyricsParagraphs(song?.lyrics ?? '') }
    case 'readingRef':
      return one(c.reading ? `${c.reading.reference} (${c.reading.translation})` : (c.values.congregationalReading ?? ''))
    case 'scripture': {
      const paragraphs = c.reading ? scriptureParagraphs(c.reading.verses, c.reading.emphasis) : []
      return { text: paragraphs.map((p) => p.runs.map((r) => r.text).join('')).join('\n'), paragraphs }
    }
    case 'creedText':
      return one(c.creed?.text ?? '')
    default:
      return key in c.values ? one(c.values[key]) : null
  }
}

export interface Change {
  pageId: string
  element: TextElement
  label: string
  current: string
  next: string
  overridden: boolean
}

const label = (e: TextElement) => e.name ?? e.bind?.key ?? 'Field'

/** Linked fields whose liturgy value has changed since they were filled. */
export function pendingChanges(doc: BulletinDoc, c: BulletinContent): Change[] {
  const out: Change[] = []
  for (const page of doc.pages)
    for (const e of page.elements) {
      if (e.type !== 'text' || !e.bind) continue
      const next = boundValue(e.bind.key, c)
      if (!next || next.text === e.bind.source) continue
      out.push({ pageId: page.id, element: e, label: label(e), current: textOf(e), next: next.text, overridden: !!e.bind.overridden })
    }
  return out
}

/** Applies the chosen changes; each updated field now tracks its new source. Manual edits stay unless chosen. */
export function applyChanges(doc: BulletinDoc, c: BulletinContent, ids: Set<string>): BulletinDoc {
  return {
    ...doc,
    pages: doc.pages.map((p) => ({
      ...p,
      elements: p.elements.map((e): Element => {
        if (e.type !== 'text' || !e.bind || !ids.has(e.id)) return e
        const next = boundValue(e.bind.key, c)
        return next ? { ...e, paragraphs: next.paragraphs, bind: { key: e.bind.key, source: next.text } } : e
      }),
    })),
  }
}

/** Restores one field to the value it was filled with. */
export function restoreSource(e: TextElement): TextElement {
  if (!e.bind) return e
  const paragraphs = e.bind.key.startsWith('lyrics:') ? lyricsParagraphs(e.bind.source) : plain(e.bind.source)
  return { ...e, paragraphs, bind: { ...e.bind, overridden: false } }
}

/** After an edit: a linked field is overridden once its text differs from its source. */
export const markEdited = (e: TextElement): TextElement =>
  !e.bind
    ? e
    : e.bind.key.startsWith('pageref:')
      ? { ...e, bind: { ...e.bind, overridden: true } }
      : { ...e, bind: { ...e.bind, overridden: textOf(e).trim() !== e.bind.source.trim() } }
