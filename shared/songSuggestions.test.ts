import { describe, expect, it } from 'vitest'
import { cppDates, eligibleQueue, findDuplicates, isoToSerial, missingColumns, parseSuggestions, readRegisterInput, readSuggestionInput, recommend, scheduleMonth, secondSunday, serialToIso, suggestionLayout, themeList, titleKey, type Suggestion } from './songSuggestions'

// The live tab's shape: three original columns, scheduled history, then unscheduled rows lower down.
const LIVE: unknown[][] = [
  ['Song Title', 'Schedule', 'Links'],
  ['Be Still My Soul', 45870],
  ['The Love of God', 46357],
  [],
  ['Because He Lives', '', 'https://www.youtube.com/watch?v=AMGoyT4TCSE&list=RDnwpXuHhpwKQ&index=9'],
  ['O Rejoice in the Lord', '', 'https://www.youtube.com/watch?v=u5q53hAk778&list=RDu5q53hAk778&start_radio=1'],
]
const s = (over: Partial<Suggestion>): Suggestion => ({ id: null, row: 2, title: 'X', schedule: null, links: [], videoId: null, author: '', themes: [], suggestedBy: '', suggestedAt: null, remarks: '', status: null, ...over })

describe('second Sundays (CPP)', () => {
  it('matches the church calendar', () => {
    expect(['2026-12', '2027-01', '2027-02', '2027-03', '2027-04'].map((m) => secondSunday(+m.slice(0, 4), +m.slice(5)))).toEqual(['2026-12-13', '2027-01-10', '2027-02-14', '2027-03-14', '2027-04-11'])
  })
  it('lists upcoming CPP dates from a Philippine date, including the day itself', () => {
    expect(cppDates('2026-12-23', 3)).toEqual(['2027-01-10', '2027-02-14', '2027-03-14'])
    expect(cppDates('2027-01-10', 1)).toEqual(['2027-01-10'])
    expect(cppDates('2027-11-20', 2)).toEqual(['2027-12-12', '2028-01-09'])
  })
})

describe('the Proposed New Songs tab', () => {
  it('reads the original three columns without needing the new ones', () => {
    const { layout, suggestions } = parseSuggestions(LIVE)
    expect(layout).toMatchObject({ headerRow: 0, title: 0, schedule: 1, links: 2, author: -1, id: -1 })
    expect(suggestions.map((x) => [x.row, x.title, x.schedule, x.videoId])).toEqual([
      [2, 'Be Still My Soul', '2025-08', null],
      [3, 'The Love of God', '2026-12', null],
      [5, 'Because He Lives', null, 'AMGoyT4TCSE'],
      [6, 'O Rejoice in the Lord', null, 'u5q53hAk778'],
    ])
  })
  it('places the new columns after the last used header, in order', () => {
    const layout = suggestionLayout(LIVE)!
    expect(missingColumns(layout, LIVE[0]).map((m) => `${m.column}@${m.index}`)).toEqual(['author@3', 'theme@4', 'suggestedBy@5', 'suggestedAt@6', 'remarks@7', 'status@8', 'id@9'])
  })
  it('reads the extended columns, wherever they are', () => {
    const rows = [['Record ID', 'Song Title', 'Theme', 'Status', 'Date Suggested', 'Schedule'], ['S-1', 'Jesus Is Mine', 'grace, Assurance', 'deferred', isoToSerial('2026-12-20'), 'March 2026']]
    expect(parseSuggestions(rows).suggestions[0]).toMatchObject({ id: 'S-1', themes: ['Assurance', 'Grace'], status: 'Deferred', suggestedAt: '2026-12-20', schedule: '2026-03' })
  })
  it('converts sheet dates both ways', () => {
    expect(serialToIso(46357)).toBe('2026-12-01')
    expect(isoToSerial('2026-12-01')).toBe(46357)
    expect(scheduleMonth('Aug 2025')).toBe('2025-08')
    expect(scheduleMonth('September 2026')).toBe('2026-09')
    expect(scheduleMonth('soon')).toBeNull()
  })
})

describe('duplicate detection', () => {
  it('ignores case, spacing, punctuation and ampersands', () => {
    expect(titleKey("  'Tis So Sweet to Trust in Jesus ")).toBe(titleKey('TIS SO SWEET TO TRUST IN JESUS'))
    expect(titleKey('Words & Music')).toBe(titleKey('words and music'))
  })
  it('finds the SongList title and active suggestions, but not withdrawn ones or other authors', () => {
    const list = [s({ row: 2, title: 'Jesus Is Mine' }), s({ row: 3, title: 'JESUS IS MINE', status: 'Withdrawn' }), s({ row: 4, title: 'Jesus is mine', author: 'Someone Else' })]
    const found = findDuplicates('Jesus is Mine!', 'Horatius Bonar', ['JESUS IS MINE', 'ABIDE WITH ME'], list)
    expect(found.songList).toBe('JESUS IS MINE')
    expect(found.suggestions.map((x) => x.row)).toEqual([2])
  })
  it('does not count the record being edited', () => {
    const a = s({ row: 2, title: 'Here Is Love' })
    expect(findDuplicates('Here is Love', '', [], [a], a).suggestions).toEqual([])
  })
})

describe('recommendations', () => {
  const queue = eligibleQueue(
    [
      s({ row: 2, title: 'Scheduled Before', schedule: '2026-10' }),
      s({ row: 9, title: 'Song C', suggestedAt: '2026-12-01' }),
      s({ row: 5, title: 'Song A' }),
      s({ row: 6, title: 'Song B' }),
      s({ row: 7, title: 'Deferred', status: 'Deferred' }),
      s({ row: 8, title: 'song a' }),
      s({ row: 10, title: 'Song D', suggestedAt: '2026-12-05' }),
      s({ row: 11, title: 'Taken', suggestedAt: '2026-12-06' }),
    ],
    new Set([titleKey('Taken')]),
  )
  it('orders the queue oldest first and skips scheduled, closed, repeated and taken songs', () => {
    expect(queue.map((x) => x.title)).toEqual(['Song A', 'Song B', 'Song C', 'Song D'])
  })
  it('fills both empty slots with the two oldest', () => {
    const r = recommend(queue, {})
    expect([r.cppSong1?.title, r.cppSong2?.title]).toEqual(['Song A', 'Song B'])
  })
  it('fills only the empty slot and never repeats a song already chosen', () => {
    expect(recommend(queue, { cppSong1: 'SONG A' })).toEqual({ cppSong2: queue[1] })
    expect(recommend(queue, { cppSong2: 'Something Else' })).toEqual({ cppSong1: queue[0] })
  })
  it('recommends nothing when both slots are filled or the queue is empty', () => {
    expect(recommend(queue, { cppSong1: 'X', cppSong2: 'Y' })).toEqual({})
    expect(recommend([], {})).toEqual({})
  })
  it('advances to the next songs once earlier ones are taken (next month after finalizing)', () => {
    const next = eligibleQueue([s({ row: 5, title: 'Song A' }), s({ row: 6, title: 'Song B' }), s({ row: 7, title: 'Song C' }), s({ row: 8, title: 'Song D' }), s({ row: 9, title: 'Song E' })], new Set(['song a', 'song b']))
    const r = recommend(next, {})
    expect([r.cppSong1?.title, r.cppSong2?.title]).toEqual(['Song C', 'Song D'])
  })
})

describe('request validation', () => {
  it('requires a title and a YouTube link in any common form', () => {
    expect(readSuggestionInput({ title: '', link: 'https://youtu.be/AMGoyT4TCSE' })).toBe('Enter the song title.')
    expect(readSuggestionInput({ title: 'A', link: 'https://example.com/x' })).toMatch(/isn’t a YouTube/)
    for (const link of ['https://www.youtube.com/watch?v=AMGoyT4TCSE', 'youtu.be/AMGoyT4TCSE', 'https://www.youtube.com/embed/AMGoyT4TCSE', 'https://youtube.com/shorts/AMGoyT4TCSE'])
      expect(readSuggestionInput({ title: 'A', link })).toMatchObject({ link })
  })
  it('cleans themes into one Title Case label each', () => {
    expect(themeList(['grace', ' Grace ', "god's  glory", 'Christian Life'])).toEqual(['Grace', "God's Glory", 'Christian Life'])
  })
  it('accepts registration only for a second Sunday', () => {
    expect(readRegisterInput({ serviceDate: '2027-01-17', songs: [] })).toMatch(/second-Sunday/)
    expect(readRegisterInput({ serviceDate: '2027-01-10', songs: [{ slot: 'cppSong1', title: 'Song A', mode: 'new' }] })).toEqual({ serviceDate: '2027-01-10', songs: [{ slot: 'cppSong1', title: 'Song A', mode: 'new' }] })
  })
})
