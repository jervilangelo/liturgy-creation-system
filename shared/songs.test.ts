import { describe, expect, it } from 'vitest'
import {
  dedupeTitles,
  displaySongTitle,
  findCommunionSong,
  isoToSerial,
  normalizeTitle,
  planLastSungUpdates,
  serialToIso,
  type SheetSongRow,
} from './songs'

const rows: SheetSongRow[] = [
  { row: 5, title: 'AMAZING GRACE', lastSung: isoToSerial('2026-10-04') },
  { row: 6, title: 'IT IS WELL', lastSung: isoToSerial('2027-01-10') }, // newer than the service
  { row: 7, title: 'HOLY, HOLY, HOLY', lastSung: null },
  { row: 8, title: 'DUPLICATE SONG', lastSung: null },
  { row: 9, title: 'Duplicate  Song', lastSung: null },
  { row: 10, title: 'BEHOLD THE LAMB (COMMUNION HYMN)', lastSung: isoToSerial('2026-12-06') },
]

describe('Sheets serial dates', () => {
  it('round-trips ISO dates', () => {
    expect(isoToSerial('1899-12-31')).toBe(1)
    expect(isoToSerial('2026-12-20')).toBe(46376)
    expect(serialToIso(46376)).toBe('2026-12-20')
  })
})

describe('planLastSungUpdates', () => {
  it('updates matched songs to the service date', () => {
    const plan = planLastSungUpdates(rows, ['Amazing Grace', 'Holy, Holy, Holy'], '2026-12-20')
    expect(plan.updates).toEqual([
      { title: 'AMAZING GRACE', row: 5, from: isoToSerial('2026-10-04'), to: 46376 },
      { title: 'HOLY, HOLY, HOLY', row: 7, from: null, to: 46376 },
    ])
  })

  it('never overwrites a more recent date with an older one', () => {
    const plan = planLastSungUpdates(rows, ['It Is Well'], '2026-12-20')
    expect(plan.updates).toEqual([])
    expect(plan.unchanged.map((u) => u.title)).toEqual(['IT IS WELL'])
  })

  it('is idempotent: the same date again changes nothing', () => {
    const applied = rows.map((r) => (r.row === 5 ? { ...r, lastSung: 46376 } : r))
    const plan = planLastSungUpdates(applied, ['Amazing Grace'], '2026-12-20')
    expect(plan.updates).toHaveLength(0)
    expect(plan.unchanged).toHaveLength(1)
  })

  it('skips duplicate titles instead of guessing', () => {
    const plan = planLastSungUpdates(rows, ['Duplicate Song'], '2026-12-20')
    expect(plan.ambiguous).toEqual(['Duplicate Song'])
    expect(plan.updates).toHaveLength(0)
  })

  it('deduplicates repeated songs and reports unknown ones', () => {
    const plan = planLastSungUpdates(rows, ['Amazing Grace', 'AMAZING  GRACE', 'Renamed Song'], '2026-12-20')
    expect(plan.updates).toHaveLength(1)
    expect(plan.notFound).toEqual(['Renamed Song'])
  })

  it('matches by title, not by row position', () => {
    const reordered = [...rows].reverse().map((r, i) => ({ ...r, row: 100 + i }))
    const plan = planLastSungUpdates(reordered, ['Holy, Holy, Holy'], '2026-12-20')
    expect(plan.updates[0]).toMatchObject({ title: 'HOLY, HOLY, HOLY', row: 103 })
  })
})

describe('displaySongTitle', () => {
  it('matches the requested examples', () => {
    expect(displaySongTitle('THERE IS A HIGHER THRONE')).toBe('There is A Higher Throne')
    expect(displaySongTitle('BEFORE THE THRONE OF GOD ABOVE')).toBe('Before the Throne of God Above')
    expect(displaySongTitle('COME THOU LONG EXPECTED JESUS')).toBe('Come Thou Long Expected Jesus')
  })
  it('handles names, apostrophes, brackets, hyphens and punctuation', () => {
    expect(displaySongTitle("A CHRISTIAN'S DAILY PRAYER")).toBe("A Christian's Daily Prayer")
    expect(displaySongTitle('ALAS! AND DID MY SAVIOR BLEED (AT THE CROSS)')).toBe('Alas! and Did My Savior Bleed (At the Cross)')
    expect(displaySongTitle('BEHOLD THE LAMB (COMMUNION HYMN)')).toBe('Behold the Lamb (Communion Hymn)')
    expect(displaySongTitle('HOLY HOLY HOLY, LORD GOD ALMIGHTY')).toBe('Holy Holy Holy, Lord God Almighty')
    expect(displaySongTitle('IN CHRIST ALONE')).toBe('In Christ Alone')
    expect(displaySongTitle('JESUS, THE VERY THOUGHT OF THEE')).toBe('Jesus, the Very Thought of Thee')
    expect(displaySongTitle('O COME, ALL YE FAITHFUL')).toBe('O Come, All Ye Faithful')
    expect(displaySongTitle('WHAT A FRIEND WE HAVE IN JESUS')).toBe('What A Friend We Have in Jesus')
    expect(displaySongTitle('GOD IS FOR US')).toBe('God is for Us')
    expect(displaySongTitle('SPIRIT-FILLED LIFE')).toBe('Spirit-Filled Life')
    expect(displaySongTitle('  TIS SO  SWEET ')).toBe('Tis So Sweet')
    expect(displaySongTitle('PSALM 1A (THAT MAN IS BLESSED)')).toBe('Psalm 1A (That Man is Blessed)')
  })
})

describe('helpers', () => {
  it('normalizes titles', () => {
    expect(normalizeTitle('  Tis  So Sweet ’ ')).toBe("TIS SO SWEET '")
  })
  it('finds the Communion song in the sheet', () => {
    expect(findCommunionSong(['BEHOLD OUR GOD', 'BEHOLD THE LAMB (COMMUNION HYMN)'])).toBe('BEHOLD THE LAMB (COMMUNION HYMN)')
    expect(findCommunionSong(['Behold The Lamb', 'BEHOLD THE LAMB (COMMUNION HYMN)'])).toBe('Behold The Lamb')
    expect(findCommunionSong(['BEHOLD OUR GOD'])).toBeNull()
    expect(findCommunionSong(['BEHOLD THE LAMB (A)', 'BEHOLD THE LAMB (B)'])).toBeNull()
  })
  it('dedupes titles', () => {
    expect(dedupeTitles(['A', ' a ', 'B', ''])).toEqual(['A', 'B'])
  })
})
