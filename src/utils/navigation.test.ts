import { expect, it } from 'vitest'
import { codes, books, expandReference } from './bible'
it('maps all canonical IDs and expands direct lookups', () => {
  expect(new Set(codes).size).toBe(66)
  codes.forEach((c, i) => expect(expandReference(c + ' 1')).toBe(books[i][0] + ' 1'))
  expect(['1 Cor 13', 'Heb 1:1–4', 'Rom 8', 'Psalm 130', 'Jn 3:16'].map(expandReference)).toEqual([
    '1 Corinthians 13',
    'Hebrews 1:1-4',
    'Romans 8',
    'Psalms 130',
    'John 3:16',
  ])
})
