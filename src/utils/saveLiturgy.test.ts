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
    expect(missingFields(TEMPLATES.regular, {}, known)).toHaveLength(14)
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
    expect(r.assignments).toEqual({ serviceLeader: 'Bro. Eder Gayondato', scriptureReader: 'Bro. Abbey Chavez', musicLead: 'Bro. Joshua Valientes', creed: 'Nicene Creed' })
    expect(r.passages).not.toHaveProperty('congregationalReading')
    expect(r.text).toContain('Congregational Reading of Creed: Nicene Creed')
    expect(r.createdAt).toBe(now.toISOString())
    expect(r.sync.status).toBe('pending')
    expect(r.sheetSongs).toEqual(['S1', 'S2', 'S3', 'S4', 'S5', 'S6']) // S1 repeated as song7
  })

  it('adds the Communion song on first Sundays', () => {
    const r = buildSavedLiturgy(draft('2027-01-03', 'communion'), TEMPLATES.communion, library, null, now)
    expect(r.sheetSongs.at(-1)).toBe('BEHOLD THE LAMB (COMMUNION HYMN)')
    expect(r.text).toContain('Communion Song: Behold The Lamb')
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
