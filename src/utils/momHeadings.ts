/**
 * Section headings the Minutes of Meeting use: the liturgy's own elements (Liturgy Planning and the
 * Bulletin) and the ministry review categories. A line that is exactly one of these, after its
 * formatting is removed, starts a new section wherever it appears. Aliases are explicit, never fuzzy.
 */
const CANONICAL = [
  // Order of worship
  'Preparatory Song', 'Welcome and Announcement', 'Call to Worship', 'Call to Worship and Prayer of Adoration', 'Congregational Singing',
  'Scripture Reading', 'Prayer of Confession', 'Congregational Reading of Scripture', 'Congregational Reading of Creed', 'Prayer of Thanksgiving',
  'Pastoral Prayer', 'Anticipatory Song', 'Sermon', 'Response Song', 'Communion', 'Communion Proper', 'Communion Fencing',
  'Congregational Prayer and Praise', 'Exhortation', 'Benediction', 'Moment of Silence and Reflection', 'Doxology',
  // Ministry and service review
  'General Observations', 'Service Leading', 'Music', 'Music Ministry', 'Scripture Reader', 'Preaching', 'Foundations Class',
  'Sunday School', 'Kids Ministry', 'Technical Ministry', 'Audio and Visual', 'Announcements', 'Special Announcements',
  'Upcoming Events', 'Ministry Concerns', 'Other', 'Other Matters', 'Action Items',
]
const ALIASES: Record<string, string> = {
  'thanksgiving prayer': 'Prayer of Thanksgiving',
  'prayer for thanksgiving': 'Prayer of Thanksgiving',
  'confession prayer': 'Prayer of Confession',
  'prayer for confession': 'Prayer of Confession',
  'confession song': 'Prayer of Confession',
  'foundation class': 'Foundations Class',
  'foundations': 'Foundations Class',
  'other concerns': 'Other Matters',
  'others': 'Other Matters',
  'other matter': 'Other Matters',
  'service leader': 'Service Leading',
  'worship leading': 'Service Leading',
  'music team': 'Music Ministry',
  'worship team': 'Music Ministry',
  'scripture readers': 'Scripture Reader',
  'scripture reading and creed': 'Scripture Reading',
  'sermon passage': 'Sermon',
  'the sermon': 'Sermon',
  'call to worship and adoration': 'Call to Worship and Prayer of Adoration',
  'welcome and announcements': 'Welcome and Announcement',
  'announcement': 'Announcements',
  'audio visual': 'Audio and Visual',
  'audio and video': 'Audio and Visual',
  'av': 'Audio and Visual',
  'tech ministry': 'Technical Ministry',
  'technical': 'Technical Ministry',
  'kids': 'Kids Ministry',
  'children’s ministry': 'Kids Ministry',
  "children's ministry": 'Kids Ministry',
  'cpp': 'Congregational Prayer and Praise',
  'action item': 'Action Items',
  'action points': 'Action Items',
  'general observation': 'General Observations',
  'general': 'General Observations',
}

const key = (s: string) => s.toLowerCase().replace(/&/g, 'and').replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim()
const BY_KEY = new Map<string, string>([...CANONICAL.map((c) => [key(c), c] as const), ...Object.entries(ALIASES).map(([a, c]) => [key(a), c] as const)])

/** List markers, numbering and emphasis that may surround a heading when it is pasted. */
export const LEADING_MARKER = /^(?:#{1,6}\s+|[-*+•●○◦▪■□·➢➤–—]\s+|(?:\d{1,3}|[IVXLC]{1,6}|[A-Za-z])[.)]\s+)/

/** The line without heading formatting: markdown, bullets, numbering, bold, trailing colon. */
export function headingText(line: string): string {
  let t = line.trim()
  for (let i = 0; i < 3; i++) t = t.replace(LEADING_MARKER, '').trim()
  t = t.replace(/^(\*\*|__)(.+)\1$/, '$2').replace(/^\*(.+)\*$/, '$1').trim()
  t = t.replace(/\s*[:：\-–—]+\s*$/, '').replace(/^(\*\*|__)(.+)\1$/, '$2').trim()
  return t.replace(/\s+/g, ' ')
}

/** The canonical heading for a line that is exactly a known section title, else null. */
export function knownHeading(line: string): string | null {
  const t = headingText(line)
  if (!t || t.length > 60 || /[.!?]$/.test(t)) return null
  const k = key(t)
  return BY_KEY.get(k) ?? BY_KEY.get(k.replace(/\s+(review|feedback|notes|comments)$/, '')) ?? null
}
