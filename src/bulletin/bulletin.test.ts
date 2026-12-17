import { describe, expect, it } from 'vitest'
import { approximate, fitText, layoutText } from './layout'
import { checkScripture, lyricsParagraphs, parseVerses } from './content'
import { bookletInfo, contentPages, impose, padBooklet, readingSpreads, resolvePageRef } from './imposition'
import { createBulletin, ORDINARY, type BulletinContent } from './templates'
import { newPage } from './templates'
import type { TextElement } from './model'

const content: BulletinContent = {
  date: '2026-12-20',
  dateText: 'December 20, 2026',
  liturgyTemplate: 'regular',
  values: { song1: 'God Rest Ye Merry Gentlemen', song7: 'Come Thou Long Expected Jesus', preacher: 'Pastor Kim Castardo', congregationalReading: 'Matthew 7:1-11' },
  songs: { song1: { title: 'God Rest Ye Merry Gentlemen', attribution: '', lyrics: 'Verse 1\nGod rest ye merry\n\nRefrain\nO tidings' } },
}
const name = (p: { name: string; role: string } | null) => (p ? (p.role === 'interior' ? p.name : p.role) : 'blank')

describe('Ordinary Sunday booklet', () => {
  const doc = createBulletin('ordinary', content)
  it('has the reference size and twelve panels in reading order', () => {
    expect(doc.pageSize).toEqual({ w: ORDINARY.w, h: ORDINARY.h })
    expect(doc.pages.map((p) => p.role)).toEqual(['front', ...Array(10).fill('interior'), 'back'])
    expect(bookletInfo(doc)).toEqual({ logical: 12, numbered: 10, imposedPages: 6, sheets: 3, blanksNeeded: 0 })
  })
  it('imposes exactly like the Canva PDF: back|front, 1|10, 9|2, 3|8, 7|4, 5|6', () => {
    const num = new Map(doc.pages.map((p, i) => [p.id, i]))
    const sides = impose(doc).map((s) => [s.left, s.right].map((p) => (p!.role === 'front' ? 'F' : p!.role === 'back' ? 'B' : String(num.get(p!.id)))))
    expect(sides).toEqual([['B', 'F'], ['1', '10'], ['9', '2'], ['3', '8'], ['7', '4'], ['5', '6']])
  })
  it('reads as front, facing pages, then back', () => {
    expect(readingSpreads(doc).map((s) => [name(s.left), name(s.right)])).toEqual([
      ['blank', 'front'],
      ['Preparatory Song', 'Congregational Singing'],
      ['Congregational Singing', 'Confession Song'],
      ['Congregational Reading of Scripture', 'Thanksgiving Song'],
      ['Congregational Singing & Giving', 'Notes'],
      ['Notes', 'Response Song and Doxology'],
      ['back', 'blank'],
    ])
  })
  it('points cover page references at wherever their content is', () => {
    const where = contentPages(doc)
    expect(Object.fromEntries(where)).toMatchObject({ song1: 1, song2: 2, song3: 3, song4: 4, reading: 5, song5: 6, song6: 7, song7: 10, doxology: 10 })
    // Insert a page after page 1: everything after moves on by one.
    const moved = { ...doc, pages: [...doc.pages.slice(0, 2), newPage('lyrics'), ...doc.pages.slice(2)] }
    const after = contentPages(moved)
    expect([after.get('song1'), after.get('song2'), after.get('song7')]).toEqual([1, 3, 11])
    const ref = doc.pages[0].elements.find((e) => e.type === 'text' && e.bind?.key === 'pageref:song7') as TextElement
    expect(resolvePageRef(ref, after).paragraphs[0].runs[0].text).toBe('11')
    const typed = { ...ref, bind: { ...ref.bind!, overridden: true } }
    expect(resolvePageRef(typed, after)).toBe(typed)
  })
  it('pads a grown booklet with blanks before the back cover, never moving content', () => {
    const grown = { ...doc, pages: [...doc.pages.slice(0, -1), newPage('notes'), doc.pages.at(-1)!] }
    expect(bookletInfo(grown).blanksNeeded).toBe(3)
    const padded = padBooklet(grown)
    expect(padded.pages.length).toBe(16)
    expect(padded.pages.at(-1)!.role).toBe('back')
    expect(padded.pages.slice(0, 12).map((p) => p.id)).toEqual(grown.pages.slice(0, 12).map((p) => p.id))
    expect(impose(padded)[0].left!.role).toBe('back')
    expect(impose(padded)[0].right!.role).toBe('front')
  })
  it('fills the cover from the liturgy and marks values as linked', () => {
    const cover = doc.pages[0].elements.filter((e): e is TextElement => e.type === 'text')
    const song1 = cover.find((e) => e.bind?.key === 'song1')!
    expect(song1.paragraphs[0].runs[0].text).toBe('God Rest Ye Merry Gentlemen')
    expect(cover.some((e) => e.paragraphs[0].runs[0].text === 'Sermon Title:')).toBe(true)
  })
  it('reads the Creed on creed Sundays and never builds a Communion bulletin', () => {
    const creed = createBulletin('ordinary', { ...content, liturgyTemplate: 'creed', values: { ...content.values, creed: 'Nicene Creed' }, creed: { name: 'Nicene Creed', text: 'I believe…' } })
    expect(creed.pages[5].name).toBe('Congregational Reading of Creed')
    expect(() => createBulletin('communion', content)).toThrow(/not available/)
  })
})

describe('CPP insert', () => {
  it('is one A2 sheet carrying the same half twice', () => {
    const doc = createBulletin('cpp', { ...content, values: { cppSong1: 'The Love of God', cppSong2: 'Glorious Christ' } })
    expect(doc.pageSize.w).toBeCloseTo(841.89)
    expect(doc.pages).toHaveLength(1)
    expect(impose(doc)).toEqual([{ left: doc.pages[0], right: doc.pages[0] }])
  })
})

describe('content', () => {
  it('keeps lyric headings bold and stanza gaps', () => {
    const p = lyricsParagraphs('Verse 1\nLine one\n\nChorus x2\nLine\nRepeat Refrain')
    expect(p.map((x) => !!x.runs[0].bold)).toEqual([true, false, false, true, false, true])
    expect(p[2].runs[0].text).toBe('')
  })
  it('parses verses and catches a reference that does not match its text', () => {
    const verses = parseVerses('Matthew 7:1–11\n\nJudging Others\n\n  [1] “Judge not, that you be not judged. [2] For with the judgment… [11] If you then… (ESV)')
    expect(verses.map((v) => v.n)).toEqual([1, 2, 11])
    expect(checkScripture('Matthew 7:12-20', verses)).toMatch(/outside Matthew 7:12-20/)
    expect(checkScripture('Matthew 7:1-11', verses)).toBeNull()
  })
})

describe('layout', () => {
  const box = (text: string, o: Partial<TextElement['style']> = {}, h = 100): TextElement => ({
    id: 't',
    type: 'text',
    x: 0,
    y: 0,
    w: 200,
    h,
    paragraphs: text.split('\n').map((t) => ({ runs: [{ text: t }] })),
    style: { font: 'charis', size: 20, color: '#000', align: 'left', lineHeight: 1, paraSpacing: 0, letterSpacing: 0, columns: 1, columnGap: 10, fit: 'manual', minSize: 12, ...o },
  })
  it('wraps, reports overflow, and never hides text', () => {
    const l = layoutText(box('one two three four five six seven eight nine ten eleven twelve', {}, 40), approximate)
    expect(l.lines.length).toBeGreaterThan(2)
    expect(l.overflow).toBe(true)
    expect(l.lines.flatMap((x) => x.segments.map((s) => s.text)).join(' ')).toContain('twelve')
  })
  it('auto-fits down to the minimum size and no further', () => {
    const many = Array.from({ length: 8 }, (_, i) => 'line ' + i).join('\n')
    const fitted = fitText(box(many, { fit: 'auto' }, 130), approximate)
    expect(fitted.overflow).toBe(false)
    expect(fitted.scale).toBeLessThan(1)
    expect(fitted.scale * 20).toBeGreaterThanOrEqual(12)
    const tooMuch = fitText(box(Array.from({ length: 40 }, () => 'x').join('\n'), { fit: 'auto' }, 100), approximate)
    expect(tooMuch.overflow).toBe(true)
    expect(tooMuch.scale * 20).toBeCloseTo(12)
  })
  it('flows into a second column', () => {
    const l = layoutText(box(Array.from({ length: 8 }, () => 'a').join('\n'), { columns: 2 }, 80), approximate)
    expect(new Set(l.lines.map((x) => x.colX)).size).toBe(2)
    expect(l.overflow).toBe(false)
  })
})
