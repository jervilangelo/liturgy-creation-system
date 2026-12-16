import { describe, expect, it } from 'vitest'
import { songsFromGrid } from './googleSheets.js'
import { isHttpUrl, isYouTubeVideo, isoToSerial } from '../shared/songs.js'

const header = { values: ['THEME', 'TITLE OF SONGS', 'Last Sung', 'Chords Link', 'Lyrics Link'].map((formattedValue) => ({ formattedValue })) }

describe('SongList grid', () => {
  it('extracts title, formula, and rich-text destinations without changing raw titles', () => {
    const url = 'https://www.youtube.com/watch?v=abc12345678&t=12'
    const [song] = songsFromGrid([{}, header, { values: [
      { formattedValue: 'Grace,  FAITH' },
      { formattedValue: 'SAMPLE SONG', hyperlink: url },
      { effectiveValue: { numberValue: isoToSerial('2024-02-29') } },
      { userEnteredValue: { formulaValue: '=HYPERLINK("https://example.org/a?b=c","Chords")' } },
      { textFormatRuns: ['javascript:alert(1)', 'https://example.org/song', 'https://example.org/alt'].map((uri) => ({ format: { link: { uri } } })) },
    ] }])
    expect(song).toMatchObject({
      title: 'SAMPLE SONG', titleUrls: [url], themes: ['Faith', 'Grace'], lastSung: '2024-02-29',
      chordsUrl: 'https://example.org/a?b=c', lyricsUrl: 'https://example.org/song', extraLyrics: ['https://example.org/alt'],
    })
    expect(isYouTubeVideo(url)).toBe(true)
  })
  it('recognizes plain URLs and hides missing or unsafe destinations', () => {
    const [song] = songsFromGrid([header, { values: [
      {}, { formattedValue: 'TEST' }, { formattedValue: 'oops' },
      { formattedValue: 'http://example.org/chords' }, { formattedValue: 'Lyrics', hyperlink: 'data:text/html,x' },
    ] }])
    expect(song).toMatchObject({ themes: [], titleUrls: [], lastSung: 'oops', chordsUrl: 'http://example.org/chords', lyricsUrl: null })
    expect(isHttpUrl('https://%')).toBe(false)
    expect(isYouTubeVideo('https://youtu.be/abc12345678')).toBe(true)
    expect(isYouTubeVideo('https://youtube.com.evil.example/watch?v=abc12345678')).toBe(false)
    expect(isYouTubeVideo('https://youtube.com/redirect?q=x')).toBe(false)
  })
})
