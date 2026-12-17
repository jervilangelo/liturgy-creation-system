import { describe, expect, it } from 'vitest'
import { TEMPLATES } from '../config/templates'
import type { LiturgyDraft } from '../types/liturgy'
import { buildSavedLiturgy, missingFields } from './saveLiturgy'

const songs = { song1: 'S1', song2: 'S2', song3: 'S3', song4: 'S4', song5: 'S5', song6: 'S6', song7: 'S1' }
const rest = {
  callToWorship: 'Ps 95',
  scriptureReading: 'Is 9',
  congregationalReading: 'Ps 51',
  sermon: 'Lk 2',
  serviceLeader: 'Bro. Eder Gayondato',
  scriptureReader: 'Bro. Abbey Chavez',
  musicLead: 'Bro. Joshua Valientes',
  pastoralPrayer: 'Pastor Mark Casas',
  communionFencing: 'Pastor Kim Castardo',
  creed: 'Nicene Creed',
  exhortation: 'Deacon JP Tolin',
  preacher: 'Pastor Kim Castardo',
  cppSong1: 'S7',
  cppSong2: 'S2',
}
const library = ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'BEHOLD THE LAMB (COMMUNION HYMN)']
const known = (t: string) => library.includes(t)
const draft = (date: string, templateId: LiturgyDraft['templateId'], extra = {}): LiturgyDraft => ({
  date,
  templateId,
  templateOverridden: false,
  values: { ...songs, ...rest, ...extra },
})

describe('missingFields', () => {
  it('requires every applicable field', () => {
    expect(missingFields(TEMPLATES.regular, {}, known)).toHaveLength(15)
    expect(missingFields(TEMPLATES.communion, draft('2027-01-03', 'communion').values, known)).toEqual([])
  })
  it('rejects songs that are no longer in the SongList', () => {
    expect(missingFields(TEMPLATES.regular, { ...songs, ...rest, song3: 'Removed Song' }, known)).toEqual(['song3'])
    // Without a loaded library the title can't be checked, so it isn't blocked.
    expect(missingFields(TEMPLATES.regular, { ...songs, ...rest, song3: 'Removed Song' }, null)).toEqual([])
  })
})

describe('buildSavedLiturgy', () => {
  const now = new Date('2026-12-15T03:00:00Z')

  it('stores the template-specific fields, text and timestamps', () => {
    const r = buildSavedLiturgy(draft('2026-12-27', 'creed'), TEMPLATES.creed, library, null, now)
    expect(r.id).toBe('2026-12-27')
    expect(r.assignments).toEqual({ preacher: 'Pastor Kim Castardo', serviceLeader: 'Bro. Eder Gayondato', scriptureReader: 'Bro. Abbey Chavez', musicLead: 'Bro. Joshua Valientes', creed: 'Nicene Creed' })
    expect(r.songs).not.toHaveProperty('cppSong1')
    expect(r.passages).not.toHaveProperty('congregationalReading')
    expect(r.text).toContain('Congregational Reading of Creed: Nicene Creed')
    expect(r.createdAt).toBe(now.toISOString())
    expect(r.sync.status).toBe('pending')
    expect(r.sheetSongs).toEqual(['S1', 'S2', 'S3', 'S4', 'S5', 'S6']) // S1 repeated as song7
  })

  it('shows title-cased songs but keeps raw sheet titles for matching', () => {
    const r = buildSavedLiturgy(draft('2026-12-20', 'regular', { song1: 'BEFORE THE THRONE OF GOD ABOVE' }), TEMPLATES.regular, library, null, now)
    expect(r.text.split('\n')[1]).toBe('Preparatory Song: Before the Throne of God Above')
    expect(r.songs.song1).toBe('BEFORE THE THRONE OF GOD ABOVE')
    expect(r.sheetSongs[0]).toBe('BEFORE THE THRONE OF GOD ABOVE')
  })

  it('requires and stores a guest preacher name', () => {
    const v = { preacher: 'Guest Preacher (Custom)' }
    expect(missingFields(TEMPLATES.regular, { ...songs, ...rest, ...v }, known)).toEqual(['guestPreacher'])
    expect(missingFields(TEMPLATES.regular, { ...songs, ...rest, ...v, guestPreacher: 'Rev. Juan Dela Cruz' }, known)).toEqual([])
    const r = buildSavedLiturgy(draft('2026-12-20', 'regular', { ...v, guestPreacher: 'Rev. Juan Dela Cruz' }), TEMPLATES.regular, library, null, now)
    expect(r.assignments).toMatchObject({ preacher: 'Guest Preacher (Custom)', guestPreacher: 'Rev. Juan Dela Cruz' })
    expect(r.text).toContain('Preacher: Rev. Juan Dela Cruz')
    // A named pastor does not keep a stale guest name in the record.
    const p = buildSavedLiturgy(draft('2026-12-20', 'regular', { guestPreacher: 'Old Guest' }), TEMPLATES.regular, library, null, now)
    expect(p.assignments).not.toHaveProperty('guestPreacher')
  })

  it('adds the Communion song on first Sundays', () => {
    const r = buildSavedLiturgy(draft('2027-01-03', 'communion'), TEMPLATES.communion, library, null, now)
    expect(r.sheetSongs.at(-1)).toBe('BEHOLD THE LAMB (COMMUNION HYMN)')
    expect(r.text).toContain('Communion Song: Behold The Lamb')
  })

  it('includes the exhortation and both CPP songs on second Sundays', () => {
    const r = buildSavedLiturgy(draft('2027-01-10', 'cpp', { song7: 'S1' }), TEMPLATES.cpp, library, null, now)
    expect(r.assignments.exhortation).toBe('Deacon JP Tolin')
    expect(r.songs).toMatchObject({ cppSong1: 'S7', cppSong2: 'S2' })
    expect(r.sheetSongs).toEqual(['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7']) // S2 repeated in CPP: sent once
    expect(r.text.endsWith('Music Lead: Bro. Joshua Valientes\n\nCongregational Prayer and Praise\nExhortation: Deacon JP Tolin\nCongregational Singing: S7\nCongregational Singing: S2')).toBe(true)
    expect(missingFields(TEMPLATES.cpp, { ...songs, ...rest, cppSong2: '' }, known)).toEqual(['cppSong2'])
  })

  it('keeps createdAt on update and flags songs removed after a confirmed sync', () => {
    const first = buildSavedLiturgy(draft('2026-12-20', 'regular'), TEMPLATES.regular, library, null, now)
    const synced = { ...first, sync: { status: 'synced' as const, confirmedSongs: first.sheetSongs } }
    const later = new Date('2026-12-16T03:00:00Z')
    const updated = buildSavedLiturgy(draft('2026-12-20', 'regular', { song6: 'S7' }), TEMPLATES.regular, library, synced, later)
    expect(updated.createdAt).toBe(first.createdAt)
    expect(updated.updatedAt).toBe(later.toISOString())
    expect(updated.reconciliation).toEqual(['S6'])
    expect(updated.sync.status).toBe('pending')
    expect(updated.sync.confirmedSongs).not.toContain('S6')
  })

  it('does not re-sync when only passages or people change', () => {
    const first = buildSavedLiturgy(draft('2026-12-20', 'regular'), TEMPLATES.regular, library, null, now)
    const synced = { ...first, sync: { status: 'synced' as const, confirmedSongs: first.sheetSongs } }
    const updated = buildSavedLiturgy(draft('2026-12-20', 'regular', { sermon: 'Lk 3' }), TEMPLATES.regular, library, synced, now)
    expect(updated.sync.status).toBe('synced')
    expect(updated.reconciliation).toEqual([])
  })
})

describe('CPP song modes', () => {
  const cpp = (extra: object) => draft('2026-12-13', 'cpp', extra)
  const combos = [
    ['two new songs', { cppSong1Mode: 'new', cppSong1: 'Wonderful, Merciful Saviour', cppSong2Mode: 'new', cppSong2: 'Brand-New Hymn' }],
    ['two reintroduced songs', {}],
    ['new then reintroduced', { cppSong1Mode: 'new', cppSong1: 'Wonderful, Merciful Saviour' }],
    ['reintroduced then new', { cppSong2Mode: 'new', cppSong2: 'Brand-New Hymn' }],
  ] as const
  it.each(combos)('saves %s, with typed titles exactly as entered', (_, extra) => {
    const d = cpp(extra)
    expect(missingFields(TEMPLATES.cpp, d.values, known)).toEqual([])
    const saved = buildSavedLiturgy(d, TEMPLATES.cpp, library, null)
    expect(saved.songs.cppSong1).toBe(d.values.cppSong1)
    expect(saved.songs.cppSong2).toBe(d.values.cppSong2)
    expect(saved.songs.cppSong1Mode).toBe(d.values.cppSong1Mode)
    for (const title of ['Wonderful, Merciful Saviour', 'Brand-New Hymn'])
      if ((Object.values(extra) as string[]).includes(title)) {
        expect(saved.text).toContain(title)
        // Not in the SongList: no Last Sung update, and not reported as a failure.
        expect(saved.sheetSongs).not.toContain(title)
      }
  })
  it('updates Last Sung for a new song already in the SongList, under its SongList title', () => {
    const saved = buildSavedLiturgy(cpp({ cppSong1Mode: 'new', cppSong1: 's7' }), TEMPLATES.cpp, library, null)
    expect(saved.sheetSongs).toContain('S7')
  })
  it('still requires a title, and still checks reintroduced songs against the SongList', () => {
    expect(missingFields(TEMPLATES.cpp, cpp({ cppSong1Mode: 'new', cppSong1: ' ' }).values, known)).toEqual(['cppSong1'])
    expect(missingFields(TEMPLATES.cpp, cpp({ cppSong1: 'Not Listed' }).values, known)).toEqual(['cppSong1'])
  })
  it('keeps the mode only for templates that have CPP songs', () => {
    const saved = buildSavedLiturgy(draft('2026-12-20', 'regular', { cppSong1Mode: 'new' }), TEMPLATES.regular, library, null)
    expect(saved.songs).not.toHaveProperty('cppSong1Mode')
  })
})
