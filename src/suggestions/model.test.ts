import { describe, expect, it } from 'vitest'
import type { Suggestion } from '../../shared/songSuggestions'
import type { CppService } from '../services/songSuggestions'
import { displayStatus, history, planningTarget, recommendations, summary, type Board } from './model'

const sug = (row: number, title: string, over: Partial<Suggestion> = {}): Suggestion => ({ id: null, row, title, schedule: null, links: [], videoId: null, author: '', themes: [], suggestedBy: '', suggestedAt: null, remarks: '', status: null, ...over })
const svc = (date: string, over: Partial<CppService> = {}): CppService => ({ date, templateId: 'cpp', overridden: false, finalized: false, saved: false, songs: { cppSong1: '', cppSong2: '' }, modes: { cppSong1: '', cppSong2: '' }, ...over })
const queue = [sug(5, 'Song A'), sug(6, 'Song B'), sug(7, 'Song C'), sug(8, 'Song D'), sug(9, 'Song E')]
const board = (services: CppService[], extra: Partial<Board> = {}): Board => ({ services, history: [], registrations: [], suggestions: queue, songTitles: [], ...extra })

describe('CPP planning', () => {
  it('recommends two songs when both CPP fields are empty', () => {
    const r = recommendations(board([svc('2027-01-10'), svc('2027-02-14')]))
    expect(r.target?.date).toBe('2027-01-10')
    expect([r.picks.cppSong1?.title, r.picks.cppSong2?.title]).toEqual(['Song A', 'Song B'])
  })
  it('recommends one song for the one empty field and keeps the planner’s choice', () => {
    const r = recommendations(board([svc('2027-01-10', { songs: { cppSong1: 'Typed In Planning', cppSong2: '' } })]))
    expect(r.picks).toEqual({ cppSong2: queue[0] })
  })
  it('shows existing selections and recommends nothing when both fields are filled', () => {
    expect(recommendations(board([svc('2027-01-10', { songs: { cppSong1: 'Song C', cppSong2: 'Song D' } })])).picks).toEqual({})
  })
  it('moves to the next CPP Sunday once the current one is finalized, with the next songs in the queue', () => {
    const jan = svc('2027-01-10', { finalized: true, saved: true, songs: { cppSong1: 'Song A', cppSong2: 'Song B' }, modes: { cppSong1: 'new', cppSong2: 'new' } })
    const r = recommendations(board([jan, svc('2027-02-14')]))
    expect(r.target?.date).toBe('2027-02-14')
    expect([r.picks.cppSong1?.title, r.picks.cppSong2?.title]).toEqual(['Song C', 'Song D'])
  })
  it('skips a second Sunday whose template was changed in Liturgy Planning', () => {
    expect(planningTarget([svc('2027-01-10', { templateId: 'regular', overridden: true }), svc('2027-02-14')])?.date).toBe('2027-02-14')
  })
  it('never recommends a song already chosen for another upcoming service', () => {
    const r = recommendations(board([svc('2027-01-10'), svc('2027-02-14', { songs: { cppSong1: 'Song A', cppSong2: '' } })]))
    expect([r.picks.cppSong1?.title, r.picks.cppSong2?.title]).toEqual(['Song B', 'Song C'])
  })
})

describe('statuses', () => {
  it('distinguishes Suggested, Scheduled, Finalized and closing statuses', () => {
    const b = board([svc('2027-01-10', { songs: { cppSong1: 'Song A', cppSong2: '' } }), svc('2027-02-14', { finalized: true, songs: { cppSong1: 'Song E', cppSong2: '' } })], {
      suggestions: [...queue, sug(10, 'Old', { schedule: '2026-10' }), sug(11, 'Paused', { status: 'Deferred' }), sug(12, 'Sung', { status: 'Introduced' })],
    })
    const { picks } = recommendations(b)
    const status = (t: string) => displayStatus(b.suggestions.find((s) => s.title === t)!, b, picks)
    expect(['Song A', 'Song B', 'Song C', 'Song E', 'Old', 'Paused', 'Sung'].map(status)).toEqual(['Scheduled', 'Suggested', 'Pending', 'Finalized', 'Finalized', 'Deferred', 'Introduced'])
  })
})

describe('summary and history', () => {
  it('counts from the records', () => {
    const fin = svc('2026-12-13', { finalized: true, saved: true, songs: { cppSong1: 'The Love of God', cppSong2: 'Be Still My Soul' }, modes: { cppSong1: 'new', cppSong2: '' } })
    const b = board([svc('2027-01-10')], { history: [fin] })
    const { picks } = recommendations(b)
    const s = summary(b, new Map(b.suggestions.map((x) => [x, displayStatus(x, b, picks)])))
    expect(s).toMatchObject({ pending: 5, scheduled: 0, finalizedNew: 1, reintroduced: 1, next: '2027-01-10' })
  })
  it('lists finalized liturgies and the sheet’s earlier months, newest first, without inventing details', () => {
    const fin = svc('2026-12-13', { finalized: true, saved: true, songs: { cppSong1: 'The Love of God', cppSong2: '' }, modes: { cppSong1: 'new', cppSong2: '' } })
    const b = board([], { history: [fin], suggestions: [sug(2, 'The Love of God', { schedule: '2026-12' }), sug(3, 'Be Still My Soul', { schedule: '2025-08' })] })
    const h = history(b)
    expect(h.map((e) => [e.date, e.source, e.songs.map((s) => [s.title, s.kind])])).toEqual([
      ['2026-12-13', 'liturgy', [['The Love of God', 'new']]],
      ['2025-08', 'sheet', [['Be Still My Soul', null]]],
    ])
  })
})
