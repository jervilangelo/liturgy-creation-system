import { describe, expect, it } from 'vitest'
import { emptySchedule, monthStep, orderedSongs, scheduleText } from './worship'
import { isSunday } from './dateUtils'
import { LISTS } from '../config/assignments'

describe('Worship Planning', () => {
  const songs = {
    song1: 'A',
    song2: 'B',
    song3: 'C',
    song4: 'B',
    song5: 'E',
    song6: 'F',
    song7: 'G',
    cppSong1: 'H',
    cppSong2: 'I',
  }
  const standard = ['A', 'B', 'C', 'B', 'E', 'F', 'G']
  it.each(['regular', 'creed'] as const)('keeps repeated songs in service order for %s', (templateId) => {
    const list = orderedSongs({ templateId, songs, sheetSongs: ['G', 'B'] })
    expect(list.map((s) => s.title)).toEqual(standard)
    expect(list[1].key).toEqual(list[3].key)
  })
  it('places both CPP songs after the response song', () => {
    expect(orderedSongs({ templateId: 'cpp', songs, sheetSongs: [] }).map((s) => s.title)).toEqual([
      ...standard,
      'H',
      'I',
    ])
  })
  it('resolves the Communion title using the saved sheet list', () => {
    expect(
      orderedSongs({ templateId: 'communion', songs, sheetSongs: ['BEHOLD THE LAMB'] }).map((s) => s.title),
    ).toEqual([...standard, 'BEHOLD THE LAMB'])
    expect(orderedSongs({ templateId: 'communion', songs: {}, sheetSongs: [] })[0].title).toBe('Behold The Lamb')
  })
  it('ignores missing song assignments', () => {
    expect(orderedSongs({ templateId: 'regular', songs: { cppSong1: 'unused' }, sheetSongs: [] })).toEqual([])
  })
  it('handles month and year transitions', () => {
    expect(monthStep('2026-12', 1)).toBe('2027-01')
    expect(monthStep('2027-01', -1)).toBe('2026-12')
    expect(Object.keys(emptySchedule('2027-01'))).toEqual([
      '2027-01-03',
      '2027-01-10',
      '2027-01-17',
      '2027-01-24',
      '2027-01-31',
    ])
    expect(Object.keys(emptySchedule('2026-12'))).toHaveLength(4)
    expect(() => emptySchedule('2026-13')).toThrow()
  })
  it('includes only Sundays, including leap-day Sundays', () => {
    const dates = Object.keys(emptySchedule('2032-02'))
    expect(dates.at(-1)).toBe('2032-02-29')
    expect(dates.every(isSunday)).toBe(true)
  })
  it('formats multiple names, including previously saved dates in unordered JSON', () => {
    const rows = emptySchedule('2026-12')
    rows['2026-12-06'] = { leader: LISTS.musicLead[0], instruments: 'A, B', backups: 'C & D' }
    const text = scheduleText(Object.fromEntries(Object.entries(rows).reverse()))
    expect(text).toContain(
      'ECCM Music Team Schedule\n\nDecember 6, 2026\nLeader: Bro. Jherwin Gadaingan\nGuitar/Piano: A, B\nBackups: C & D',
    )
    expect(text.indexOf('December 13')).toBeLessThan(text.indexOf('December 20'))
  })
})
