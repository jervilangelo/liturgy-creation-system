import type { Para } from './model'

/** Section headings in lyrics, bold in the bulletin: Verse 1, Chorus x2, Refrain, Bridge, Repeat Chorus… */
const HEADING = /^(verse(\s*\d+)?|chorus|refrain|bridge|pre-?chorus|tag|intro|outro|ending|coda|interlude|repeat\b.*)(\s*x\s*\d+)?\s*:?$/i

/** Lyrics as typed or pasted: one paragraph per line, headings bold, blank lines kept as stanza gaps. */
export function lyricsParagraphs(text: string): Para[] {
  const lines = text.replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim().split('\n')
  return lines.map((line) => {
    const t = line.trimEnd()
    return HEADING.test(t.trim()) ? { runs: [{ text: t.trim(), bold: true }] } : { runs: [{ text: t }] }
  })
}

export interface Verse {
  n: number
  text: string
}
export type Emphasis = 'alternate' | 'none'

/** ESV-style text ("[1] In the beginning… (ESV)") into numbered verses, headings dropped. */
export function parseVerses(text: string): Verse[] {
  const body = text.replace(/\(ESV\)\s*$/, '').replace(/\s+/g, ' ')
  const out: Verse[] = []
  const re = /\[(\d+)\]\s*/g
  let m: RegExpExecArray | null
  const marks: { n: number; at: number; end: number }[] = []
  while ((m = re.exec(body))) marks.push({ n: +m[1], at: m.index, end: re.lastIndex })
  marks.forEach((mark, i) => {
    const t = body.slice(mark.end, marks[i + 1]?.at ?? body.length).trim()
    if (t) out.push({ n: mark.n, text: t })
  })
  return out
}

/** One paragraph per verse with a superscript number; alternate verses bold for responsive reading. */
export function scriptureParagraphs(verses: Verse[], emphasis: Emphasis = 'alternate'): Para[] {
  return verses.map((v, i) => ({
    runs: [
      { text: String(v.n), sup: true, bold: emphasis === 'alternate' && i % 2 === 1 },
      { text: ' ' + v.text, bold: emphasis === 'alternate' && i % 2 === 1 },
    ],
  }))
}

/** "Matthew 7:12-20" → { chapter 7, from 12, to 20 }; whole chapters and single verses too. */
export function referenceRange(reference: string) {
  const m = /(\d+)\s*:\s*(\d+)(?:\s*[-–—]\s*(?:(\d+)\s*:\s*)?(\d+))?\s*$/.exec(reference.trim())
  if (!m) return null
  return { chapter: +m[1], from: +m[2], to: m[4] ? +m[4] : +m[2], toChapter: m[3] ? +m[3] : +m[1] }
}

/**
 * The printed verses must belong to the printed reference. Catches, for example, a heading of
 * Matthew 7:12-20 over the text of Matthew 7:1-11. Returns a problem to show, or null.
 */
export function checkScripture(reference: string, verses: Verse[]): string | null {
  if (!verses.length) return 'The Scripture text is empty.'
  const range = referenceRange(reference)
  if (!range || range.toChapter !== range.chapter) return null
  const outside = verses.filter((v) => v.n < range.from || v.n > range.to)
  if (outside.length)
    return `The text includes verse ${outside.map((v) => v.n).join(', ')}, outside ${reference}. Check the reference and the text.`
  if (verses[0].n !== range.from) return `The text starts at verse ${verses[0].n}, but ${reference} starts at verse ${range.from}.`
  return null
}
