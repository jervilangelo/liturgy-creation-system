import { describe, expect, it } from 'vitest'
import { isoToSerial, parseThemes, sheetDate } from '../../shared/songs'
import { todayIn } from './dateUtils'
import { classifyUsage, initialFilters, matchingSongs, monthsBefore, prepareSong, sorts } from './songPicker'

describe('Manila Last Sung dates', () => {
  const today = '2026-12-16'
  it.each([
    ['2026-12-16', 'red'], ['2026-10-16', 'red'], ['2026-10-15', 'softRed'],
    ['2026-08-16', 'softRed'], ['2026-08-15', 'yellow'], ['2026-07-16', 'yellow'],
    ['2026-07-15', 'green'], [null, 'gray'], ['', 'gray'], ['2026-12-17', 'future'],
    ['2025-02-29', 'invalid'], ['bad', 'invalid'],
  ])('classifies %s as %s', (date, expected) => {
    expect(classifyUsage(date, today)).toBe(expected)
  })

  it('clamps month ends through leap years and year changes', () => {
    expect(monthsBefore('2024-07-31', 5)).toBe('2024-02-29')
    expect(monthsBefore('2025-07-31', 5)).toBe('2025-02-28')
    expect(monthsBefore('2026-01-31', 2)).toBe('2025-11-30')
    expect(classifyUsage('2024-02-29', '2024-06-30')).toBe('softRed')
    expect(classifyUsage('2024-02-28', '2024-06-30')).toBe('yellow')
  })

  it('changes date at midnight in Manila', () => {
    expect(todayIn(undefined, new Date('2026-12-15T15:59:59Z'))).toBe('2026-12-15')
    expect(todayIn(undefined, new Date('2026-12-15T16:00:00Z'))).toBe(today)
  })

  it('accepts serials and visualization dates without rolling invalid dates forward', () => {
    expect(sheetDate(isoToSerial(today) + 0.9)).toBe(today)
    expect(sheetDate('Date(2026,11,16)')).toBe(today)
    expect(sheetDate('12/16/2026')).toBe(today)
    expect(sheetDate('   ')).toBeNull()
    expect(classifyUsage(sheetDate('Date(2025,1,29)'), today)).toBe('invalid')
    expect(classifyUsage(sheetDate(99999999), today)).toBe('invalid')
  })
})

describe('local song picker', () => {
  const song = (title: string, themes: string, lastSung: string | null) =>
    prepareSong({ title, themes: parseThemes(themes), lyricsUrl: null, chordsUrl: null, lastSung }, '2026-12-16')
  const songs = [
    song('HOLY, HOLY', ' worship , GRACE, grace ', '2026-12-01'),
    song('ZION', 'Faith, New   Theme', '2026-01-01'),
    song('AMEN', '', null),
  ]
  const titles = (filter: Partial<typeof initialFilters>) =>
    matchingSongs(songs, { ...initialFilters, ...filter }).map((s) => s.title)
  it('preserves titles and combines any chosen theme with usage and title', () => {
    expect(songs[0].themes).toEqual(['Grace', 'Worship'])
    expect(titles({ themes: ['New Theme', 'Grace'] })).toEqual(['HOLY, HOLY', 'ZION'])
    expect(titles({ themes: ['Grace', 'Faith'], query: 'holy holy', usage: 'red' })).toEqual(['HOLY, HOLY'])
    expect(titles({ themes: ['Uncategorized'], usage: 'gray' })).toEqual(['AMEN'])
    expect(titles({ themes: ['Grace'], usage: 'green' })).toEqual([])
  })
  it('sorts by title, ordered themes and date, keeping never sung songs available', () => {
    expect(sorts.map((sort) => titles({ sort }))).toEqual([
      ['AMEN', 'HOLY, HOLY', 'ZION'], ['ZION', 'HOLY, HOLY', 'AMEN'],
      ['ZION', 'HOLY, HOLY', 'AMEN'], ['ZION', 'HOLY, HOLY', 'AMEN'],
      ['HOLY, HOLY', 'ZION', 'AMEN'], ['AMEN', 'HOLY, HOLY', 'ZION'],
    ])
  })
})
