import { expect, it, vi } from 'vitest'
import { commentary, henrySections } from './commentary'

it('preserves section starts and original paragraphs without invented ranges', () => {
  const sections = henrySections({
    introduction: 'Opening',
    content: [{ type: 'verse', number: 4, content: ['First.', 'Next.'] }],
  })
  expect(sections).toEqual([
    { title: 'Introduction', text: 'Opening' },
    { title: 'From verse 4', verse: 4, text: 'First.\n\nNext.' },
  ])
})
it('does not fetch outside published coverage or silently substitute another author', async () => {
  const spy = vi.spyOn(globalThis, 'fetch')
  try {
    for (const ref of ['Romans 8', 'Psalms 27']) {
      expect((await commentary({ source: 'spurgeon', ref })).sections).toHaveLength(0)
    }
    expect((await commentary({ source: 'henry', ref: 'Song of Solomon 1' })).sections).toHaveLength(0)
    expect(spy).not.toHaveBeenCalled()
  } finally {
    spy.mockRestore()
  }
})
