import type { Passage } from '../../shared/scripture'
import { chapterOf } from './bible'

export function quotationLimit(p: Passage, notes: string) {
  const book = chapterOf(p.canonical)
  if (!book || !/\d+(?::\d+)?(?:[–-]\d+(?::\d+)?)?$/.test(p.canonical) ||
      /[,;]/.test(p.canonical) || /\d.*[a-z]/i.test(p.canonical.replace(/^[123] /,'')) ||
      p.limited || !Number.isInteger(p.verses) || p.verses < 1 || p.verses > 500 || p.verses*2 >= book.verses)
    return 'Choose a complete, single passage of up to 500 verses and less than half a book.'
  const words = (s:string) => s.match(/[\p{L}\p{N}]+/gu)?.length ?? 0
  const letters = (s:string) => s.replace(/[^\p{L}\p{N}]/gu,'').length
  if (words(notes)<=3*words(p.text) || letters(notes)<=3*letters(p.text))
    return 'For combined export, Scripture must comprise less than 25% of the text. Try a shorter passage.'
}

