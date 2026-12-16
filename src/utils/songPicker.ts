import { displaySongTitle, isHttpUrl, isYouTubeVideo, normalizeTitle, type Song } from '../../shared/songs'
import { daysInMonth, parseIsoDate, todayIn, toIsoDate } from './dateUtils'

export const usageLabels = {
  red: 'Within 2 Months',
  softRed: 'Over 2 to 4 Months',
  yellow: 'Over 4 to 5 Months',
  green: 'Over 5 Months',
  gray: 'No Recorded Usage',
}
export type Usage = keyof typeof usageLabels | 'invalid' | 'future'

/** Like EDATE, clamp to the last day of the target month. */
export function monthsBefore(iso: string, count: number) {
  const d = parseIsoDate(iso)!
  const first = new Date(Date.UTC(d.year, d.month - 1 - count, 1))
  const year = first.getUTCFullYear()
  const month = first.getUTCMonth() + 1
  return toIsoDate({ year, month, day: Math.min(d.day, daysInMonth(year, month)) })
}

export function classifyUsage(date: string | null, today = todayIn()): Usage {
  if (!date?.trim()) return 'gray'
  if (!parseIsoDate(date)) return 'invalid'
  if (date > today) return 'future'
  if (date >= monthsBefore(today, 2)) return 'red'
  if (date >= monthsBefore(today, 4)) return 'softRed'
  return date >= monthsBefore(today, 5) ? 'yellow' : 'green'
}

function elapsed(date: string, today: string) {
  const days = (Date.parse(today) - Date.parse(date)) / 86400000
  if (!days) return 'today'
  if (days === 1) return 'yesterday'
  const a = parseIsoDate(today)!
  const b = parseIsoDate(date)!
  let months = (a.year - b.year) * 12 + a.month - b.month
  if (date > monthsBefore(today, months)) months--
  const [n, unit] = months ? [months, 'month'] : days >= 7 ? [Math.floor(days / 7), 'week'] : [days, 'day']
  return n + ' ' + unit + (n === 1 ? '' : 's') + ' ago'
}

const dateFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' })
const searchKey = (s: string) => normalizeTitle(s).replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim()
const compare = new Intl.Collator('en', { sensitivity: 'base', numeric: true }).compare

export function references(song: Song) {
  const links = new Map<string, string>()
  const add = (url: string | null, label: string) => {
    if (isHttpUrl(url) && !links.has(url)) links.set(url, isYouTubeVideo(url) ? 'Listen' : label)
  }
  for (const url of [song.lyricsUrl, ...(song.extraLyrics ?? [])]) add(url, 'Lyrics')
  for (const url of [song.chordsUrl, ...(song.extraChords ?? [])]) add(url, 'Chords')
  for (const url of song.titleUrls ?? []) add(url, 'Reference')
  return Array.from(links, ([url, label]) => ({ url, label })).sort((a, b) => Number(b.label === 'Listen') - Number(a.label === 'Listen'))
}

export function prepareSong(song: Song, today: string) {
  const date = song.lastSung
  const usage = classifyUsage(date, today)
  const dateText = usage === 'invalid' ? 'Invalid Last Sung date: ' + date
    : !date?.trim() ? 'No recorded usage'
    : 'Last sung ' + dateFormat.format(new Date(date)) + ' · ' + (usage === 'future' ? 'Future date' : elapsed(date, today))
  const themes = song.themes?.length ? song.themes : ['Uncategorized']
  return {
    ...song, themes, usage, dateText, links: references(song),
    display: displaySongTitle(song.title), key: searchKey(song.title), themeKey: themes.join(', '),
  }
}

export type PickerSong = ReturnType<typeof prepareSong>
export const sorts = ['Title: A–Z', 'Title: Z–A', 'Theme: A–Z', 'Last Sung: Oldest First', 'Last Sung: Most Recent First', 'Never Sung'] as const
export const initialFilters = { query: '', themes: [] as string[], usage: '', sort: 'Title: A–Z' }

export function matchingSongs(songs: PickerSong[], filters: typeof initialFilters) {
  const q = searchKey(filters.query)
  const themes = new Set(filters.themes)
  const matches = songs.filter((song) =>
    song.key.includes(q) && (!filters.usage || filters.usage === song.usage) &&
    (!themes.size || song.themes.some((theme) => themes.has(theme))))
  return matches.sort((a, b) => {
    const title = compare(a.title, b.title)
    switch (filters.sort) {
      case 'Title: Z–A': return -title
      case 'Theme: A–Z': return compare(a.themeKey, b.themeKey) || title
      case 'Never Sung': return Number(b.usage === 'gray') - Number(a.usage === 'gray') || title
      case 'Last Sung: Oldest First':
      case 'Last Sung: Most Recent First': {
        const x = a.usage === 'invalid' ? null : a.lastSung
        const y = b.usage === 'invalid' ? null : b.lastSung
        if (!x || !y) return Number(!x) - Number(!y) || title
        return (filters.sort === 'Last Sung: Oldest First' ? compare(x, y) : compare(y, x)) || title
      }
      default: return title
    }
  })
}
