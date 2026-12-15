import { describe, expect, it } from 'vitest'
import { acknowledged, fromServer, keepMine, localEdit, mergeServer, rejected, remoteField, acceptTheirs, type ServerDraft } from './draftState'

const row = (over: Partial<ServerDraft> = {}): ServerDraft => ({
  service_date: '2026-12-20',
  template_id: 'regular',
  template_overridden: false,
  draft_data: { sermon: 'Hebrews 7', song1: 'ABIDE WITH ME' },
  field_versions: { sermon: 3, song1: 2 },
  field_editors: { sermon: 'Jervil' },
  version: 3,
  status: 'draft',
  finalized_by: null,
  finalized_at: null,
  ...over,
})

describe('shared draft state', () => {
  it('applies remote changes to other fields and ignores old or duplicate events', () => {
    let s = fromServer(row())
    s = remoteField(s, 'callToWorship', 'Psalm 1', 4, 'Joshua')
    expect(s.values.callToWorship).toBe('Psalm 1')
    s = remoteField(s, 'callToWorship', 'Psalm 2', 4) // duplicate revision
    s = remoteField(s, 'sermon', 'Old', 2) // out of order
    expect(s.values.callToWorship).toBe('Psalm 1')
    expect(s.values.sermon).toBe('Hebrews 7')
  })

  it('treats an empty value as a real change (field cleared)', () => {
    const s = remoteField(fromServer(row()), 'song1', '', 5)
    expect(s.values).not.toHaveProperty('song1')
  })

  it('never overwrites what I am typing; it becomes a conflict instead', () => {
    let s = localEdit(fromServer(row()), 'sermon', 'Hebrews 8')
    s = remoteField(s, 'sermon', 'Hebrews 9', 6, 'Joshua')
    expect(s.values.sermon).toBe('Hebrews 8')
    expect(s.conflicts.sermon).toEqual({ theirs: 'Hebrews 9', rev: 6, editor: 'Joshua' })
    expect(acceptTheirs(s, 'sermon').values.sermon).toBe('Hebrews 9')
    const kept = keepMine(s, 'sermon')
    expect(kept.pending.sermon).toEqual({ value: 'Hebrews 8', baseRev: 6 })
    expect(kept.conflicts).toEqual({})
  })

  it('confirms my write and keeps newer typing pending', () => {
    let s = localEdit(fromServer(row()), 'sermon', 'Heb')
    s = localEdit(s, 'sermon', 'Hebrews 10')
    expect(s.pending.sermon.baseRev).toBe(3)
    s = acknowledged(s, 'sermon', 'Heb', 7)
    expect(s.pending.sermon).toEqual({ value: 'Hebrews 10', baseRev: 7 })
    s = acknowledged(s, 'sermon', 'Hebrews 10', 8)
    expect(s.pending).toEqual({})
    expect(s.revs.sermon).toBe(8)
  })

  it('a rejected stale write shows the saved value as a conflict', () => {
    let s = localEdit(fromServer(row()), 'sermon', 'Mine')
    s = rejected(s, 'sermon', 'Theirs', 9, 'Angelo')
    expect(s.conflicts.sermon.theirs).toBe('Theirs')
    expect(s.values.sermon).toBe('Mine')
  })

  it('on reconnect keeps unsaved edits whose field did not change, and flags those that did', () => {
    let s = localEdit(fromServer(row()), 'sermon', 'Offline edit')
    s = localEdit(s, 'song1', 'AMAZING GRACE')
    const latest = row({ draft_data: { sermon: 'Changed by B', song1: 'ABIDE WITH ME' }, field_versions: { sermon: 10, song1: 2 }, version: 10 })
    s = mergeServer(s, latest)
    expect(s.pending.song1).toEqual({ value: 'AMAZING GRACE', baseRev: 2 })
    expect(s.conflicts.sermon?.theirs).toBe('Changed by B')
    expect(s.values.sermon).toBe('Offline edit')
  })
})
