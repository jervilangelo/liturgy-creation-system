import { describe, expect, it } from 'vitest'
import { adjacent, books } from './bible'
import { readReference } from './studyNavigation'

describe('passage search', () => {
  it.each([
    ['Hebrews 7', 'Hebrews 7'], ['Hebrews 7:1-10', 'Hebrews 7:1-10'], ['Heb 7', 'Hebrews 7'], ['heb 7', 'Hebrews 7'], ['John 3:16', 'John 3:16'],
    ['Romans 8:28-39', 'Romans 8:28-39'], ['Psalm 130', 'Psalms 130'], ['Genesis 1', 'Genesis 1'], ['1 Corinthians 13', '1 Corinthians 13'],
    ['1 Cor 13:4-7', '1 Corinthians 13:4-7'], ['Romans', 'Romans 1'], ['jn 1', 'John 1'], ['Jude 3', 'Jude 3'],
  ])('opens %s', (input, ref) => expect(readReference(input)).toEqual({ ref }))
  it.each([['', /Type a reference/], ['Hezekiah 1', /isn’t recognised/], ['Hebrews 14', /Hebrews has 13 chapters/]])(
    'explains %s', (input, message) => expect((readReference(input) as { error: string }).error).toMatch(message),
  )
})

describe('previous and next chapter', () => {
  it('crosses book boundaries and stops at the ends of the canon', () => {
    expect(adjacent('Hebrews 13', 1)).toBe('James 1')
    expect(adjacent('Matthew 1', -1)).toBe('Malachi 4')
    expect(adjacent('Hebrews 7', -1)).toBe('Hebrews 6')
    expect(adjacent('Genesis 1', -1)).toBeUndefined()
    expect(adjacent('Revelation 22', 1)).toBeUndefined()
  })
  it('knows all 66 books and their chapter counts', () => {
    expect(books).toHaveLength(66)
    expect(books.slice(0, 39).reduce((n, b) => n + b[1], 0)).toBe(929)
    expect(books.slice(39).reduce((n, b) => n + b[1], 0)).toBe(260)
  })
})