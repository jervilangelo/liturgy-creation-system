import { expect, it } from 'vitest'
import { passageId, referenceKey, isEdition } from '../../shared/editions'
it('restricts provider requests to known editions and Protestant book IDs', () => {
  for (const q of ['Tobit 1', 'Bel 1', 'John 22', 'Genesis 0', 'Jude 2', 'Romans 1:9-3', 'Romans 1/../../'])
    expect(passageId(q)).toBeUndefined()
  expect(isEdition('constructor')).toBe(false)
  expect(passageId('Heb 1:1–4')?.id).toBe('HEB.1.1-HEB.1.4')
  expect(referenceKey('Psalm 130')).toEqual(referenceKey('Psalms 130'))
})
