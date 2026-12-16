import { describe, expect, it } from 'vitest'
import { parseGviz } from './songSource'

/** Shaped like the real SongList gviz response (labels detected, extra blank columns). */
function gviz(rows: unknown[][], labels = true) {
  const header = ['TITLE OF SONGS', 'Lyrics Link', 'Last Sung', 'WORDS AND MUSIC BY', 'THEME', 'Remarks', 'Chords Link', '']
  const cols = header.map((label, i) => ({ id: String(i), label: labels ? label : '', type: i === 2 ? 'date' : 'string' }))
  const body = (labels ? rows : [header.map((h, i) => (i === 2 ? null : h)), ...rows]).map((r) => ({
    c: r.map((v) => (v === null ? null : { v })),
  }))
  return `/*O_o*/\ngoogle.visualization.Query.setResponse(${JSON.stringify({ status: 'ok', table: { cols, rows: body } })});`
}

const rows = [
  ['A MIGHTY FORTRESS IS OUR GOD', 'Lyrics', 'Date(2026,6,19)', null, 'Sovereignty', null, 'Chords', null],
  ['NEW SONG ADDED THIS MONTH', 'https://example.org/lyrics', null, null, null, null, 'NONE', null],
  ['   ', null, null, null, null, null, null, null],
  ['TIS SO SWEET TO TRUST IN JESUS', '-', 'Date(2026,9,25)', null, null, null, null, null],
]

describe('parseGviz', () => {
  it('reads every titled row, with dates and link states', () => {
    expect(parseGviz(gviz(rows))).toEqual([
      { title: 'A MIGHTY FORTRESS IS OUR GOD', themes: ['Sovereignty'], lastSung: '2026-07-19', lyricsUrl: null, chordsUrl: null, lyricsInSheet: true, chordsInSheet: true },
      { title: 'NEW SONG ADDED THIS MONTH', themes: [], lastSung: null, lyricsUrl: 'https://example.org/lyrics', chordsUrl: null, lyricsInSheet: false, chordsInSheet: false },
      { title: 'TIS SO SWEET TO TRUST IN JESUS', themes: [], lastSung: '2026-10-25', lyricsUrl: null, chordsUrl: null, lyricsInSheet: false, chordsInSheet: false },
    ])
  })

  it('finds the header row when gviz does not detect labels', () => {
    expect(parseGviz(gviz(rows, false)).map((s) => s.title)).toHaveLength(3)
  })

  it('surfaces query errors', () => {
    const text = 'google.visualization.Query.setResponse({"status":"error","errors":[{"detailed_message":"Invalid sheet"}]});'
    expect(() => parseGviz(text)).toThrow('Invalid sheet')
  })
})
