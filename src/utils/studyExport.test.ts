import { expect, it } from 'vitest'
import { exportLimit } from './studyExport'
import { fingerprint } from './studyLayout'

const passage = { canonical: 'Romans 8:1', text: 'example', verses: 1, limited: false }
it('permits complete ESV selections under ministry permission only', () => {
  expect(exportLimit('ESV', passage)).toBeUndefined()
  for (const edition of ['NASB20', 'NIV', 'KJV'] as const)
    expect(exportLimit(edition, { ...passage, edition })).toBeTruthy()
  for (const change of [{ limited: true }, { verses: 0 }, { verses: 501 }])
    expect(exportLimit('ESV', { ...passage, ...change })).toBeTruthy()
})
it('detects changes to the passage even with unchanged length', () => {
  expect(fingerprint('abc')).not.toBe(fingerprint('acb'))
})
