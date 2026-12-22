import { describe, expect, it } from 'vitest'
import type { ChordFile } from '../../shared/chords'
import type { ServiceEntry } from '../../shared/assignmentHistory'
import type { Song } from '../../shared/songs'
import { TEMPLATES, templateFields } from '../config/templates'
import { overviewRange } from './period'
import { readiness } from './readiness'
import { selections, songProfile, songStats, type SavedLiturgy } from './songs'

const chord = (name: string): ChordFile => ({ id: name, name, mimeType: 'application/pdf', createdTime: '2026-01-01T00:00:00Z', modifiedTime: '2026-01-01T00:00:00Z', size: 1, folder: '' })
const song = (title: string, extra: Partial<Song> = {}): Song => ({ title, lastSung: null, lyricsUrl: null, chordsUrl: null, ...extra })
const service = (date: string, songs?: ServiceEntry['songs'], cancelled = false): ServiceEntry => ({
  date, column: 'D', cancelled, cells: { service_leader: 'Eder', scripture_reader: 'Joshua' } as ServiceEntry['cells'], songs,
})
const empty = { liturgy: null, draft: null, bulletin: false }

describe('overview periods', () => {
  it('previous month spans the whole month, including January into December', () => {
    expect(overviewRange('prev-month', '2027-01-12', { from: '', to: '' })).toEqual({ from: '2026-12-01', to: '2026-12-31' })
    expect(overviewRange('prev-month', '2027-03-05', { from: '', to: '' })).toEqual({ from: '2027-02-01', to: '2027-02-28' })
  })
})

describe('upcoming Sunday readiness', () => {
  const sunday = '2027-01-17' // a regular Sunday
  const fields = new Set(templateFields(TEMPLATES.regular))

  it('with nothing started, the liturgy requires attention and Kids items cannot be verified', () => {
    const r = readiness(sunday, empty, undefined, [], true)
    expect(r.template).toBe('regular')
    expect(r.items.find((i) => i.id === 'liturgy')!.status).toBe('attention')
    expect(r.items.find((i) => i.id === 'sheet')!.status).toBe('unknown')
    for (const id of ['kids-teacher', 'kids-assistant', 'kids-lesson', 'kids-food']) expect(r.items.find((i) => i.id === id)!.status).toBe('unknown')
  })

  it('fields outside the template are not applicable and never lower the percentage', () => {
    const r = readiness(sunday, empty, undefined, [], true)
    for (const id of ['preacher', 'serviceLeader', 'scriptureReader', 'musicLead'] as const) {
      expect(r.items.find((i) => i.id === id)!.status === 'na').toBe(!fields.has(id))
    }
    const counted = r.items.filter((i) => i.status !== 'na' && i.status !== 'unknown')
    expect(r.percent).toBe(Math.round((counted.filter((i) => i.status === 'ready').length / counted.length) * 100))
  })

  it('a finalized, synced liturgy with every chord found is fully ready', () => {
    const values: Record<string, string> = {}
    for (const f of fields) values[f] = f.startsWith('song') || f.startsWith('cppSong') ? `Hymn ${f}` : 'Someone'
    const chords = [...fields].filter((f) => f.startsWith('song') || f.startsWith('cppSong')).map((f) => chord(`Hymn ${f}.pdf`))
    const r = readiness(sunday, { liturgy: { template: 'regular', assignments: values, songs: values, sync: 'synced', syncedAt: null, version: 2 }, draft: null, bulletin: true }, service(sunday), chords, true)
    expect(r.items.filter((i) => i.status !== 'na' && i.status !== 'unknown').every((i) => i.status === 'ready')).toBe(true)
    expect(r.percent).toBe(100)
  })

  it('names the songs whose chord PDFs are missing, and cannot verify an unread folder', () => {
    const values = { song1: 'Amazing Grace' }
    const s = { liturgy: null, draft: { template: 'regular', values, status: 'draft', updatedAt: '' }, bulletin: false }
    expect(readiness(sunday, s, undefined, [], true).items.find((i) => i.id === 'chords')).toMatchObject({ status: 'attention', detail: 'Missing for Amazing Grace' })
    expect(readiness(sunday, s, undefined, null, true).items.find((i) => i.id === 'chords')!.status).toBe('unknown')
    expect(readiness(sunday, s, undefined, [], true).items.find((i) => i.id === 'liturgy')!.status).toBe('progress')
  })
})

describe('song analytics', () => {
  const today = '2026-12-22'
  const library = [song('Amazing Grace', { themes: ['Grace'], lastSung: '2026-12-13', lyricsUrl: 'x' }), song('Be Thou My Vision', { themes: ['Devotion'], lastSung: '2026-01-04' }), song('Never Sung')]
  const liturgies: SavedLiturgy[] = [{ date: '2026-12-13', template: 'regular', songs: { song1: 'Amazing Grace', song2: 'Not In Library' }, modes: { cppSong1Mode: null, cppSong2Mode: null } }]
  const services = [
    service('2026-12-13', { song1: 'Be Thou My Vision' }), // same date as the liturgy: the liturgy wins
    service('2026-12-06', { song1: 'amazing grace' }),
    service('2026-11-29', { song1: 'Be Thou My Vision' }, true), // cancelled
    service('2026-12-27', { song1: 'Amazing Grace' }), // upcoming: scheduled, not sung
  ]
  const all = selections(liturgies, services, today)

  it('counts each service once, preferring the finalized liturgy, and skips cancelled services', () => {
    expect(all.filter((s) => s.date === '2026-12-13').map((s) => s.raw)).toEqual(['Amazing Grace', 'Not In Library'])
    expect(all.some((s) => s.date === '2026-11-29')).toBe(false)
    expect(all.find((s) => s.date === '2026-12-27')!.upcoming).toBe(true)
  })

  it('upcoming selections are never counted as sung', () => {
    const stats = songStats(library, all, [chord('Amazing Grace.pdf')], { from: null, to: null }, today)
    const grace = stats.rows.find((r) => r.title === 'Amazing Grace')!
    expect(grace.count).toBe(2)
    expect(grace.last).toBe('2026-12-13')
    expect(stats.library.scheduled).toBe(3)
    expect(stats.library.unique).toBe(2)
  })

  it('matches titles case-insensitively and reports titles missing from the SongList', () => {
    const stats = songStats(library, all, [chord('Amazing Grace.pdf')], { from: null, to: null }, today)
    expect(stats.rows.find((r) => r.title === 'Amazing Grace')!.chords).toBe('pdf')
    expect(stats.rows.find((r) => r.title === 'Be Thou My Vision')!.chords).toBe('missing')
    expect(stats.unmatched.map((u) => u.raw)).toEqual(['Not In Library'])
    expect(stats.library.missingChords).toBe(2)
  })

  it('without the chords folder, chord coverage is not checked rather than missing', () => {
    const stats = songStats(library, all, null, { from: null, to: null }, today)
    expect(stats.library.withChords).toBeNull()
    expect(stats.rows.every((r) => r.chords === 'unknown' || r.chords === 'link')).toBe(true)
  })

  it('uses the Last Sung rules for recency and limits counts to the period', () => {
    const stats = songStats(library, all, null, { from: '2026-12-10', to: '2026-12-31' }, today)
    expect(stats.rows.find((r) => r.title === 'Amazing Grace')!.count).toBe(1)
    expect(stats.recency.red.map((r) => r.title)).toContain('Amazing Grace')
    expect(stats.recency.green.map((r) => r.title)).toContain('Be Thou My Vision')
    expect(stats.recency.gray.map((r) => r.title)).toContain('Never Sung')
  })

  it('records CPP kinds only as the liturgy recorded them', () => {
    const cpp = selections([{ date: '2026-12-13', template: 'cpp', songs: { cppSong1: 'Fresh Song', cppSong2: 'Old Song' }, modes: { cppSong1Mode: 'new', cppSong2Mode: 'reintroduce' } }], [service('2026-11-08', { cppSong1: 'Sheet Song' })], today)
    expect(cpp.map((s) => s.cpp)).toEqual(['not recorded', 'new', 'reintroduced'])
  })

  it('flags titles that differ only in punctuation or case as possible duplicates', () => {
    const lib = [song('It Is Well'), song('It is well!'), song('Amazing Grace'), song('Be Thou My Vision')]
    expect(songStats(lib, [], null, { from: null, to: null }, today).library.duplicates).toEqual([['It Is Well', 'It is well!']])
  })

  it('builds a song profile from all recorded services', () => {
    const stats = songStats(library, all, null, { from: null, to: null }, today)
    const key = stats.rows.find((r) => r.title === 'Amazing Grace')!.key
    const p = songProfile(stats, all, key, today)!
    expect(p.history.map((h) => h.date)).toEqual(['2026-12-06', '2026-12-13', '2026-12-27'])
    expect(p.thisMonth).toBe(2)
    expect(p.monthly).toEqual([{ month: '2026-12', count: 2 }])
  })
})
