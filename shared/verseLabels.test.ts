import { describe, expect, it } from 'vitest'
import { verseLabels } from './scripture'

describe('verseLabels', () => {
  it('marks where a new chapter starts', () => {
    expect(verseLabels('[31] a\n\n  [1] b [2] c (ESV)', 'Genesis 1:31–2:2')).toEqual(['31', '2:1', '2'])
    expect(verseLabels('[7] a [8] b (ESV)', '1 John 4:7–8')).toEqual(['7', '8'])
    expect(verseLabels('[1] a [2] b', 'Hebrews 7')).toEqual(['1', '2'])
  })
})
