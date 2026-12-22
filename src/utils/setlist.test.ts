import { describe, expect, it } from 'vitest'
import { setlist } from './setlist'

const all = { song1: 'Amazing Grace', song2: 'How Great Thou Art', song3: 'Be Thou My Vision', song4: 'Come Ye Sinners', song5: 'To Him Who Is Able', song6: 'Before the Throne', song7: 'It Is Well', cppSong1: 'A New Song', cppSong1Mode: 'new', cppSong2: 'Old Hymn', cppSong2Mode: 'reintroduce' }

describe('Sunday setlist', () => {
  it('lists the regular template’s songs in liturgical order', () => {
    expect(setlist('regular', all).map((s) => s.position)).toEqual(['Preparatory Song', 'Congregational Song 1', 'Congregational Song 2', 'Song of Confession', 'Song of Thanksgiving', 'Song Before Sermon', 'Response Song'])
  })
  it('adds the fixed Communion Song on First Sundays', () => {
    const items = setlist('communion', all)
    expect(items.find((s) => s.slot === 'communion')).toMatchObject({ position: 'Communion Song', title: 'Behold The Lamb' })
  })
  it('includes typed CPP songs, new or reintroduced, only on Second Sundays', () => {
    expect(setlist('cpp', all).filter((s) => s.slot.startsWith('cpp'))).toEqual([
      { slot: 'cppSong1', position: 'CPP Song 1', title: 'A New Song', cpp: 'new' },
      { slot: 'cppSong2', position: 'CPP Song 2', title: 'Old Hymn', cpp: 'reintroduced' },
    ])
    expect(setlist('regular', all).some((s) => s.slot.startsWith('cpp'))).toBe(false)
  })
  it('skips empty fields', () => {
    expect(setlist('creed', { song1: 'Amazing Grace', song2: '  ' }).map((s) => s.title)).toEqual(['Amazing Grace'])
    expect(setlist('creed', {})).toEqual([])
  })
})