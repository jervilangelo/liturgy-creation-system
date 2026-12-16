import { books, codes, expandReference } from './bible.js'

export const editions = {
  ESV: { name: 'English Standard Version', id: null, exportText: true },
  NASB20: { name: 'New American Standard Bible 2020', id: 'a761ca71e0b3ddcf-01', exportText: false },
  NIV: { name: 'New International Version 2011', id: '78a9f6124f344018-01', exportText: false },
  KJV: { name: 'King James Version, American Edition', id: 'a6aee10bb058511c-02', exportText: false },
} as const
export type Edition = keyof typeof editions
export const isEdition = (value: string): value is Edition => Object.hasOwn(editions, value)

// Never pass an arbitrary reference, book or provider ID through to API.Bible.
export function passageId(input: string) {
  const ref = expandReference(input)
  const i = books.findIndex(([name]) => ref.startsWith(name + ' '))
  if (i < 0) return
  const [name, max] = books[i]
  const m = /^(\d+)(?::(\d+)(?:-(?:(\d+):)?(\d+))?)?$/.exec(ref.slice(name.length + 1))
  if (!m) return
  const [, chapter, start, endChapter, end] = m
  if (
    +chapter < 1 ||
    +chapter > max ||
    (start && +start < 1) ||
    (end && +end < 1) ||
    (endChapter && (+endChapter < +chapter || +endChapter > max)) ||
    (end && (!endChapter || endChapter === chapter) && +end < +start)
  )
    return
  const code = codes[i]
  const id =
    code +
    '.' +
    chapter +
    (start ? '.' + start : '') +
    (end ? '-' + code + '.' + (endChapter || chapter) + '.' + end : '')
  return { id, code, chapter: +chapter, reference: ref }
}
export function referenceKey(ref: string) {
  return (passageId(ref)?.id ?? ref).toLowerCase()
}
