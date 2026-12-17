import { describe, expect, it } from 'vitest'
import { chordKey, findCandidates, groupSheets, indexSheets, libraryCounts, looseChordKey, resolveSheet, sameSheet, type ChordFile } from './chords'

let n = 0
const file = (name: string, mimeType = 'image/jpeg', createdTime = '2024-04-26T03:00:00Z', folder = ''): ChordFile => ({
  id: 'file-id-' + String(++n).padStart(4, '0'),
  name,
  mimeType,
  createdTime,
  modifiedTime: createdTime,
  size: 1000,
  folder,
})
const pdf = (name: string, createdTime = '2024-12-13T03:00:00Z') => file(name, 'application/pdf', createdTime)

// Names as they appear in the real chord folder.
const library = [
  pdf("A Christian's Daily Prayer (Sovereign Grace) Chord Chart.pdf"),
  file('A Mighty Fortress is Our God', 'image/jpeg', '2025-08-07T03:00:00Z'),
  file('Copy of A Mighty Fortress Is Our God', 'image/jpeg', '2024-06-20T03:00:00Z'),
  pdf('All Creatures of our God and King C guitar.pdf'),
  pdf('All Praise to Him - Key C'),
  file('Amazing Grace', 'image/jpeg', '2024-04-26T03:00:01Z'),
  file('Amazing Grace', 'image/jpeg', '2024-04-26T03:00:02Z'),
  file('Be Thou My Vision'),
  pdf('Beautiful Savior Chords.pdf'),
  file('Christ The Sure And Steady Anchor (Key of C)'),
  file('Christ The Sure And Steady Anchor (Key of D)'),
  file('Forgiven', 'image/jpeg', '2025-12-19T03:00:00Z'),
  file('Forgiven', 'image/jpeg', '2024-04-26T03:00:01Z'),
  file('Forgiven', 'image/jpeg', '2024-04-26T03:00:02Z'),
  file('Holy Holy Holy'),
  file('In Christ Alone'),
  file('My Hope Is Built On Nothingless'),
  file('Not In Me'),
  pdf('Not In Me.pdf', '2025-07-25T03:00:00Z'),
  file('Psalm 34.png', 'image/png'),
  pdf('The Church�s One Foundation.pdf'),
  file('Notes.txt', 'text/plain'),
]
const index = indexSheets(groupSheets(library))
const match = (title: string) => resolveSheet(index, title)

describe('chord keys', () => {
  it('ignores case, punctuation, separators, spacing and extensions', () => {
    expect(chordKey('AMAZING GRACE.pdf')).toBe(chordKey('Amazing Grace'))
    expect(chordKey('in christ alone.pdf')).toBe(chordKey('In Christ Alone'))
    expect(chordKey('Be-Thou-My-Vision.pdf')).toBe(chordKey('Be Thou My Vision'))
    expect(chordKey('  Come,_O   Sinner .JPG')).toBe('come o sinner')
    expect(chordKey('All Hail The Power Of Jesus’ Name')).toBe(chordKey("ALL HAIL THE POWER OF JESUS' NAME"))
  })
  it('drops notes and qualifiers only in the loose form', () => {
    expect(looseChordKey('Christ The Sure And Steady Anchor (Key of C)')).toBe('christthesureandsteadyanchor')
    expect(looseChordKey('All Creatures of our God and King C guitar.pdf')).toBe('allcreaturesofourgodandking')
    expect(looseChordKey('All Praise to Him - Key C')).toBe('allpraisetohim')
    expect(looseChordKey('Psalm 23')).not.toBe(looseChordKey('Psalm 34'))
  })
})

describe('matching', () => {
  it('matches exact normalized names regardless of capitalization', () => {
    expect(match('AMAZING GRACE')).toMatchObject({ tier: 'exact', sheet: { kind: 'image' } })
    expect(match('IN CHRIST ALONE')?.tier).toBe('exact')
    expect(match('BE THOU MY VISION')?.tier).toBe('exact')
    expect(match('HOLY, HOLY, HOLY')?.tier).toBe('exact')
    expect(match("THE CHURCH'S ONE FOUNDATION")?.tier).toBe('exact')
  })
  it('groups same-day scans into pages and keeps later scans as versions', () => {
    expect(match('AMAZING GRACE')?.sheet.files.map((f) => f.createdTime)).toEqual([
      '2024-04-26T03:00:01Z',
      '2024-04-26T03:00:02Z',
    ])
    const forgiven = match('FORGIVEN')!
    expect(forgiven.options.map((s) => [s.files.length, !!s.single])).toEqual([[1, false], [2, false], [1, true], [1, true]])
  })
  it('prefers a PDF over scans with the same name and offers both', () => {
    const notInMe = match('NOT IN ME')!
    expect(notInMe.sheet.kind).toBe('pdf')
    expect(notInMe.options).toHaveLength(2)
  })
  it('falls back to approximate matches after exact ones', () => {
    expect(match('ALL CREATURES OF OUR GOD AND KING')?.tier).toBe('close')
    expect(match('BEAUTIFUL SAVIOR')?.tier).toBe('close')
    expect(match('MY HOPE IS BUILT ON NOTHING LESS')?.tier).toBe('close')
    expect(match('ALL PRAISE TO HIM')?.tier).toBe('close')
    expect(match('CHRIST THE SURE AND STEADY ANCHOR')?.options).toHaveLength(2)
    expect(match('A MIGHTY FORTRESS IS OUR GOD')).toMatchObject({ tier: 'exact', options: [{ name: 'A Mighty Fortress is Our God' }] })
  })
  it('does not invent matches', () => {
    expect(match('PSALM 23')).toBeNull()
    expect(match('GRACE')).toBeNull()
    expect(match('BE STILL MY SOUL')).toBeNull()
    expect(findCandidates(index, 'NOTES')).toBeNull()
  })
  it('keeps a remembered link while its file exists, and falls back when it is gone', () => {
    const chosen = match('NOT IN ME')!.options[1]
    expect(resolveSheet(index, 'NOT IN ME', { file: chosen.files.at(-1)!.id, single: false })).toMatchObject({ tier: 'linked', sheet: chosen })
    expect(resolveSheet(index, 'NOT IN ME', { file: 'deleted-file-id', single: false })?.tier).toBe('exact')
    expect(resolveSheet(index, 'SOMETHING NEW', { file: 'deleted-file-id', single: false })).toBeNull()
  })
  it('counts detected, matched and unmatched sheets', () => {
    expect(libraryCounts(index, ['AMAZING GRACE', 'NOT IN ME'], [])).toEqual({ detected: 19, matched: 3, unmatched: 16 })
  })
})

describe('the converted PDF library', () => {
  const day = '2026-12-17T05:00:00Z'
  const converted = indexSheets(
    groupSheets([
      file('Amazing Grace(1).pdf', 'application/pdf', '2026-12-17T05:00:01Z'),
      file('Amazing Grace.pdf', 'application/pdf', '2026-12-17T05:00:02Z'),
      file('I Want To Know You.pdf', 'application/pdf', day),
      file('I Want To Know You(2).pdf', 'application/pdf', day),
      file('I Want To Know You(1).pdf', 'application/pdf', day),
      file('All Hail The Power Of Jesus_ Name.pdf', 'application/pdf', day),
      file('Come Thou Almighty King .pdf', 'application/pdf', day),
      file('He Will Keep You (Psalm 121).pdf', 'application/pdf', day),
    ]),
  )
  it('reads "Title(1).pdf" files uploaded together as later pages of one sheet', () => {
    const grace = resolveSheet(converted, 'AMAZING GRACE')!
    expect(grace.tier).toBe('exact')
    expect(grace.sheet.files.map((f) => f.name)).toEqual(['Amazing Grace.pdf', 'Amazing Grace(1).pdf'])
    expect(resolveSheet(converted, 'I WANT TO KNOW YOU')!.sheet.files.map((f) => f.name)).toEqual([
      'I Want To Know You.pdf',
      'I Want To Know You(1).pdf',
      'I Want To Know You(2).pdf',
    ])
  })
  it('offers each part on its own and remembers a single-file choice', () => {
    const grace = resolveSheet(converted, 'AMAZING GRACE')!
    expect(grace.options.map((o) => [o.name, o.files.length, !!o.single])).toEqual([
      ['Amazing Grace', 2, false],
      ['Amazing Grace', 1, true],
      ['Amazing Grace(1)', 1, true],
    ])
    const second = grace.options[2]
    const chosen = resolveSheet(converted, 'AMAZING GRACE', { file: second.id, single: true })!
    expect(chosen.tier).toBe('linked')
    expect(sameSheet(chosen.sheet, second)).toBe(true)
    expect(resolveSheet(converted, 'AMAZING GRACE', { file: second.id, single: false })!.sheet.files).toHaveLength(2)
  })
  it('matches names that lost punctuation in conversion', () => {
    expect(resolveSheet(converted, "ALL HAIL THE POWER OF JESUS' NAME")?.tier).toBe('exact')
    expect(resolveSheet(converted, 'COME THOU ALMIGHTY KING')?.tier).toBe('exact')
    expect(resolveSheet(converted, 'HE WILL KEEP YOU')?.tier).toBe('close')
  })
  it('accepts a shortened file name only when nothing closer exists', () => {
    const short = indexSheets(groupSheets([pdf('It Is Well.pdf'), pdf('Come Ye Sinners.pdf'), pdf('Come Ye Sinners Poor And Needy.pdf')]))
    expect(resolveSheet(short, 'IT IS WELL WITH MY SOUL')).toMatchObject({ tier: 'close', sheet: { name: 'It Is Well' } })
    expect(resolveSheet(short, 'COME YE SINNERS POOR AND NEEDY')?.options.map((o) => o.name)).toEqual(['Come Ye Sinners Poor And Needy'])
    expect(resolveSheet(short, 'IT')).toBeNull()
  })
})
