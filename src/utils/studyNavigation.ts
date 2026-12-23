import { passageId } from '../../shared/editions'
import { books, chapterOf, expandReference } from './bible'

/** A reference typed in the search field: a book with an optional chapter and verses ("Heb 7", "1 Cor 13:4-7"). */
export function readReference(input: string): { ref: string } | { error: string } {
  const raw = input.trim()
  if (!raw) return { error: 'Type a reference such as “Hebrews 7” or “John 3:16”.' }
  const expanded = expandReference(raw)
  // A book name alone opens its first chapter.
  if (/^[123]?\s*[a-z.\s]+$/i.test(expanded) && chapterOf(expanded + ' 1')) return { ref: expanded + ' 1' }
  if (passageId(expanded) || (chapterOf(expanded) && /^\D+\s\d+$/.test(expanded))) return { ref: expanded }
  const name = expanded.replace(/^Psalm\b/i, 'Psalms').toLowerCase()
  const book = books.find(([n]) => name === n.toLowerCase() || name.startsWith(n.toLowerCase() + ' '))
  return {
    error: book
      ? `${book[0]} has ${book[1]} ${book[1] === 1 ? 'chapter' : 'chapters'}. Check the chapter and verses.`
      : 'That book isn’t recognised. Try “Heb 7” or “1 Cor 13:4-7”.',
  }
}
