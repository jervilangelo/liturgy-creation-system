import { books, expandReference } from './bible'

/**
 * A light check of a typed Scripture reference, for a warning under the field. It flags only what
 * is clearly wrong (an unknown book, a chapter the book doesn't have, a range that runs backwards
 * such as "Matthew 6:45-34"); anything it can't read is left alone. It never changes the value.
 */
export function referenceProblem(input: string): string | null {
  const raw = input.trim()
  if (!raw) return null
  const expanded = expandReference(raw)
  const book = books.find(([name]) => expanded.toLowerCase().startsWith(name.toLowerCase() + ' '))
  if (!book) {
    return /^[123]?\s*[a-z]/i.test(raw) && /\d/.test(raw) ? 'This book isn’t recognised. Check the spelling.' : null
  }
  const [name, chapters] = book
  const rest = expanded.slice(name.length).trim()
  for (const segment of rest.split(/[;,]/)) {
    const m = /^\s*(\d+)(?::(\d+))?(?:\s*-\s*(?:(\d+):)?(\d+))?\s*$/.exec(segment)
    if (!m) continue
    const c1 = Number(m[1])
    const v1 = m[2] ? Number(m[2]) : null
    const c2 = m[3] ? Number(m[3]) : null
    const end = m[4] ? Number(m[4]) : null
    if (c1 < 1 || c1 > chapters) return `${name} has ${chapters} chapter${chapters === 1 ? '' : 's'}.`
    if (c2 !== null && (c2 > chapters || c2 < c1)) return 'The range runs backwards or past the last chapter.'
    if (end !== null) {
      if (v1 === null && c2 === null && (end < c1 || end > chapters)) return 'The chapter range runs backwards or past the last chapter.'
      if (v1 !== null && c2 === null && end < v1) return `The verse range runs backwards (${v1} to ${end}).`
    }
    if (v1 === 0 || end === 0) return 'Verses start at 1.'
  }
  return null
}
