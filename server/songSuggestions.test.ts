import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeSheets, liveShape } from './fakeSheets'
import type { SheetsConfig } from './googleSheets'
import { createSuggestion, listSuggestions, memoryLock, registerSongs, updateSuggestion } from './songSuggestions'

const config: SheetsConfig = { auth: { kind: 'federated', audience: 'aud', serviceAccount: 'sa@x', oidcToken: 'oidc' }, spreadsheetId: 'sheet', sheetName: 'SongList' }
let sheets: ReturnType<typeof fakeSheets>
const tab = (title: string) => sheets.tabs.find((t) => t.title === title)!
const songTitles = () => tab('Song List').rows.slice(4).map((r) => String(r[0] ?? '')).filter(Boolean)
const input = { title: 'In Christ Alone', link: 'https://youtu.be/rn9-JQZAhGw', author: 'Getty, Townend', themes: ['christ', 'Assurance'], remarks: 'For Easter', suggestedBy: 'Jervil' }

beforeEach(() => {
  sheets = fakeSheets(liveShape())
  vi.stubGlobal('fetch', sheets.fetch)
})
afterEach(() => vi.unstubAllGlobals())

describe('Proposed New Songs records', () => {
  it('reads the existing rows without changing the tab', async () => {
    const { suggestions, extended } = await listSuggestions(config)
    expect(extended).toBe(false)
    expect(suggestions.map((s) => s.title)).toEqual(['Be Still My Soul', 'Jesus Is Mine', 'The Love of God', 'Because He Lives', 'O Rejoice in the Lord'])
    expect(sheets.calls.every((c) => c.method === 'GET')).toBe(true)
  })

  it('adds a suggestion after the last row, adding only the missing header cells', async () => {
    const saved = await createSuggestion(config, input, { today: '2026-12-23', songTitles: songTitles() })
    const rows = tab('Proposed New Songs').rows
    expect(rows[0]).toEqual(['Song Title', 'Schedule', 'Links', 'Words & Music By', 'Theme', 'Suggested By', 'Date Suggested', 'Remarks', 'Status', 'Record ID'])
    expect(rows.slice(1, 8).map((r) => r.slice(0, 3))).toEqual(liveShape()[1].rows.slice(1).map((r) => r.slice(0, 3))) // history untouched
    expect(saved).toMatchObject({ row: 9, title: 'In Christ Alone', themes: ['Assurance', 'Christ'], suggestedBy: 'Jervil', suggestedAt: '2026-12-23', status: 'Pending', videoId: 'rn9-JQZAhGw' })
    expect(saved.id).toMatch(/^S-[A-Z0-9]{8}$/)
    expect(tab('Proposed New Songs').formats).toMatchObject({ '8,6': 'mmmm d, yyyy' })
  })

  it('refuses a second active suggestion of the same song unless it is a different song', async () => {
    await expect(createSuggestion(config, { ...input, title: 'because he lives!' }, { today: '2026-12-23', songTitles: songTitles() })).rejects.toMatchObject({ status: 409 })
    const other = await createSuggestion(config, { ...input, title: 'Because He Lives' }, { today: '2026-12-23', songTitles: songTitles(), distinct: true })
    expect(other.title).toBe('Because He Lives')
  })

  it('accepts a song already in the SongList (a reintroduction suggestion)', async () => {
    const saved = await createSuggestion(config, { ...input, title: 'A Mighty Fortress Is Our God' }, { today: '2026-12-23', songTitles: songTitles() })
    expect(saved.status).toBe('Pending')
  })

  it('edits a row written before Record IDs, checking its title, and gives it an ID', async () => {
    const saved = await updateSuggestion(config, { row: 7, title: 'Because He Lives' }, { themes: ['Resurrection'], status: 'Deferred' })
    expect(saved).toMatchObject({ row: 7, themes: ['Resurrection'], status: 'Deferred' })
    expect(saved.id).toMatch(/^S-/)
    await expect(updateSuggestion(config, { row: 7, title: 'Someone Else' }, { remarks: 'x' })).rejects.toMatchObject({ status: 409 })
  })
})

describe('finalized CPP registration', () => {
  it('adds genuinely new songs once, leaves listed songs alone, and marks the suggestions Finalized', async () => {
    const lock = memoryLock()
    await updateSuggestion(config, { row: 7, title: 'Because He Lives' }, { author: 'Bill & Gloria Gaither', themes: ['Resurrection', 'Christian Hope'] })
    const songs = [
      { slot: 'cppSong1' as const, title: 'Because He Lives', mode: 'new' as const },
      { slot: 'cppSong2' as const, title: "'Tis So Sweet to Trust in Jesus", mode: 'reintroduced' as const },
    ]
    const first = await registerSongs(config, lock, '2027-01-10', songs)
    expect(first.map((r) => r.status)).toEqual(['registered', 'reintroduced'])
    const list = tab('Song List').rows
    const added = list.find((r) => r[0] === 'BECAUSE HE LIVES')!
    expect(list.indexOf(added)).toBe(9) // first empty table row, inside the table
    expect(added).toEqual(['BECAUSE HE LIVES', null, 46397, 'Bill & Gloria Gaither', 'Christian Hope, Resurrection'])
    const marked = (await listSuggestions(config)).suggestions.find((s) => s.title === 'Because He Lives')!
    expect(marked).toMatchObject({ status: 'Finalized', schedule: '2027-01' })

    // Saving again, or retrying: no second row.
    const again = await registerSongs(config, lock, '2027-01-10', songs)
    expect(again.map((r) => r.status)).toEqual(['registered', 'reintroduced'])
    expect(tab('Song List').rows.filter((r) => r[0] === 'BECAUSE HE LIVES')).toHaveLength(1)
  })

  it('does not add a song someone already typed into the SongList under other capitals', async () => {
    tab('Song List').rows.splice(9, 0, ['because he lives'])
    const r = await registerSongs(config, memoryLock(), '2027-01-10', [{ slot: 'cppSong1', title: 'Because He Lives', mode: 'new' }])
    expect(r[0].status).toBe('listed')
    expect(tab('Song List').rows.filter((row) => String(row[0]).toLowerCase() === 'because he lives')).toHaveLength(1)
  })

  it('records a new song entered directly in Liturgy Planning in the suggestions history', async () => {
    await registerSongs(config, memoryLock(), '2027-01-10', [{ slot: 'cppSong2', title: 'Before the Throne', mode: 'new' }])
    const s = (await listSuggestions(config)).suggestions.find((x) => x.title === 'Before the Throne')
    expect(s).toMatchObject({ status: 'Finalized', schedule: '2027-01', remarks: 'Added from Liturgy Planning' })
  })

  it('reports a failed write without claiming success, and a retry then registers once', async () => {
    const lock = memoryLock()
    const song = [{ slot: 'cppSong1' as const, title: 'O Rejoice in the Lord', mode: 'new' as const }]
    const realFetch = sheets.fetch
    let failBatch = true
    vi.stubGlobal('fetch', (u: string, init?: RequestInit) => (failBatch && init?.method === 'POST' ? ((failBatch = false), Promise.resolve(new Response('{}', { status: 503 }))) : realFetch(u, init)))
    const first = await registerSongs(config, lock, '2027-01-10', song)
    expect(first[0].status).toBe('failed')
    expect(tab('Song List').rows.some((r) => r[0] === 'O REJOICE IN THE LORD')).toBe(false)
    const retry = await registerSongs(config, lock, '2027-01-10', song)
    expect(retry[0].status).toBe('registered')
    expect(tab('Song List').rows.filter((r) => r[0] === 'O REJOICE IN THE LORD')).toHaveLength(1)
  })

  it('serializes simultaneous registrations so each takes its own row', async () => {
    const lock = memoryLock()
    const [a, b] = await Promise.all([
      registerSongs(config, lock, '2027-01-10', [{ slot: 'cppSong1', title: 'Song One', mode: 'new' }]),
      registerSongs(config, lock, '2027-02-14', [{ slot: 'cppSong1', title: 'Song Two', mode: 'new' }]),
    ])
    expect([a[0].status, b[0].status]).toEqual(['registered', 'registered'])
    const rows = tab('Song List').rows
    expect(rows.findIndex((r) => r[0] === 'SONG ONE')).not.toBe(rows.findIndex((r) => r[0] === 'SONG TWO'))
  }, 15000)
})
