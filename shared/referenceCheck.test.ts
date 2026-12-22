import { describe, expect, it } from 'vitest'
import { referenceProblem } from './referenceCheck'

describe('Scripture reference check', () => {
  it.each(['Matthew 6:25-34', 'Psalm 150:1', 'Nehemiah 11:1-36', '2 Corinthians 5', 'John 1:1-5, 14', 'Hebrews 7', 'Gen 1:1-2:3', 'Romans 8-9', 'Jude 1:3', ''])(
    'accepts %s', (ref) => expect(referenceProblem(ref)).toBeNull(),
  )
  it('flags a backwards verse range such as the December 6 reference', () => {
    expect(referenceProblem('Matthew 6:45–34')).toBe('The verse range runs backwards (45 to 34).')
  })
  it('flags chapters a book does not have and backwards chapter ranges', () => {
    expect(referenceProblem('Jude 2')).toBe('Jude has 1 chapter.')
    expect(referenceProblem('Romans 9-8')).toMatch(/backwards/)
  })
  it('flags an unknown book but leaves free-form notes alone', () => {
    expect(referenceProblem('Hezekiah 3:1')).toMatch(/isn’t recognised/)
    expect(referenceProblem('See bulletin')).toBeNull()
  })
})
