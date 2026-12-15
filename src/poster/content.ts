import { displaySongTitle } from '../../shared/songs'
import { FIELDS, templateFields } from '../config/templates'
import type { FieldId, FieldValues, LiturgyTemplate } from '../types/liturgy'
import { formatServiceDate } from '../utils/dateUtils'
import { resolvedValue } from '../utils/fieldValues'

export type PosterItem = { kind: 'line'; text: string } | { kind: 'bullet'; text: string } | { kind: 'gap' }

export interface PosterContent {
  /** "December 20 2026" (no comma, as on the Canva poster). */
  date: string
  items: PosterItem[]
}

/**
 * The poster's order of worship, built from the same template and form values as the text
 * liturgy. The poster adds the elements the church prints but does not paste in chat
 * (Welcome, Benediction, Moment of Silence, Doxology) and lists songs as bullets.
 */
export function buildPosterContent(template: LiturgyTemplate, date: string, values: FieldValues): PosterContent {
  const has = new Set(templateFields(template))
  const value = (id: FieldId) => {
    const raw = resolvedValue(id, values)
    return raw && FIELDS[id].kind === 'song' ? displaySongTitle(raw) : raw
  }
  const items: PosterItem[] = []
  const line = (text: string) => items.push({ kind: 'line', text })
  const labelled = (label: string, id: FieldId) => line(value(id) ? `${label}: ${value(id)}` : `${label}:`)
  const bullet = (id: FieldId) => {
    if (value(id)) items.push({ kind: 'bullet', text: value(id) })
  }

  labelled('Preparatory Song', 'song1')
  line('Welcome and Announcement')
  labelled('Call to Worship and Prayer of Adoration', 'callToWorship')
  bullet('song2')
  bullet('song3')
  if (has.has('scriptureReading')) labelled('Scripture Reading', 'scriptureReading')
  line('Prayer of Confession')
  bullet('song4')
  if (has.has('creed')) labelled('Congregational Reading of Creed', 'creed')
  else labelled('Congregational Reading of Scripture', 'congregationalReading')
  line('Prayer of Thanksgiving')
  bullet('song5')
  line('Pastoral Prayer')
  bullet('song6')
  labelled('Sermon Passage', 'sermon')
  labelled('Response Song', 'song7')
  if (template.id === 'communion') {
    line('Communion Proper')
    line('Communion Song: Behold The Lamb')
  }
  line('Benediction')
  line('Moment of Silence and Reflection')
  line('Doxology')
  if (has.has('cppSong1')) {
    line('Congregational Prayer and Praise')
    bullet('cppSong1')
    bullet('cppSong2')
  }

  items.push({ kind: 'gap' })
  labelled('Preacher', 'preacher')
  labelled('Service Leader', 'serviceLeader')
  if (has.has('pastoralPrayer')) labelled('Pastoral Prayer', 'pastoralPrayer')
  if (has.has('communionFencing')) labelled('Communion Fencing', 'communionFencing')
  labelled('Music Leader', 'musicLead')
  labelled('Scripture Reader', 'scriptureReader')
  if (has.has('exhortation')) labelled('Exhortation', 'exhortation')

  return { date: formatServiceDate(date).replace(',', ''), items }
}
