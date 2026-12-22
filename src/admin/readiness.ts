import { groupSheets, indexSheets, findCandidates, type ChordFile } from '../../shared/chords'
import type { ServiceEntry } from '../../shared/assignmentHistory'
import { TEMPLATES, templateFields, FIELDS } from '../config/templates'
import type { FieldId, TemplateId } from '../types/liturgy'
import { detectTemplate } from '../utils/dateUtils'
import type { WorkspaceSummary } from './data'

/**
 * Upcoming Sunday Readiness: what is prepared for the nearest Sunday, using only the template's
 * own fields (an unused field is never "missing") and only what can be verified. Nothing here
 * changes any record.
 */
export type ReadyStatus = 'ready' | 'progress' | 'attention' | 'na' | 'unknown'
export interface ReadyItem {
  id: string
  label: string
  status: ReadyStatus
  detail: string
}
export const READY_TEXT: Record<ReadyStatus, string> = { ready: 'Ready', progress: 'In Progress', attention: 'Requires Attention', na: 'Not Applicable', unknown: 'Unable to Verify' }

const SONG_FIELDS: FieldId[] = ['song1', 'song2', 'song3', 'song4', 'song5', 'song6', 'song7', 'cppSong1', 'cppSong2']
const PEOPLE: [FieldId, string][] = [['preacher', 'Preacher assigned'], ['serviceLeader', 'Service Leader assigned'], ['scriptureReader', 'Scripture/Creed Reader assigned'], ['musicLead', 'Music Leader assigned']]

export function readiness(sunday: string, s: WorkspaceSummary['sunday'], schedule: ServiceEntry | undefined, chords: readonly ChordFile[] | null, chordsChecked: boolean) {
  const liturgy = s.liturgy
  const draft = s.draft
  const template = ((liturgy?.template ?? draft?.template ?? detectTemplate(sunday)) as TemplateId)
  const fields = new Set(templateFields(TEMPLATES[template] ?? TEMPLATES[detectTemplate(sunday)]))
  const values: Record<string, string> = liturgy ? { ...liturgy.assignments, ...liturgy.songs } : (draft?.values ?? {})
  const val = (id: FieldId) => (values[id] ?? '').trim()
  const items: ReadyItem[] = []

  items.push(liturgy
    ? { id: 'liturgy', label: 'Liturgy Planning finalized', status: 'ready', detail: `Finalized (version ${liturgy.version})` }
    : draft
      ? { id: 'liturgy', label: 'Liturgy Planning finalized', status: 'progress', detail: 'A draft exists but is not finalized' }
      : { id: 'liturgy', label: 'Liturgy Planning finalized', status: 'attention', detail: 'No liturgy started for this Sunday' })
  for (const [id, label] of PEOPLE) {
    if (!fields.has(id)) items.push({ id, label, status: 'na', detail: `Not part of the ${TEMPLATES[template].name} template` })
    else items.push(val(id) ? { id, label, status: 'ready', detail: val(id) } : { id, label, status: liturgy || draft ? 'attention' : 'progress', detail: 'Not chosen yet' })
  }
  const songs = SONG_FIELDS.filter((f) => fields.has(f))
  const chosen = songs.filter((f) => val(f))
  items.push(!songs.length
    ? { id: 'songs', label: 'Worship songs selected', status: 'na', detail: 'No songs in this template' }
    : chosen.length === songs.length
      ? { id: 'songs', label: 'Worship songs selected', status: 'ready', detail: `${chosen.length} of ${songs.length}` }
      : { id: 'songs', label: 'Worship songs selected', status: chosen.length ? 'progress' : liturgy || draft ? 'attention' : 'progress', detail: `${chosen.length} of ${songs.length} chosen` })
  if (!chosen.length) items.push({ id: 'chords', label: 'Chord PDFs available', status: 'unknown', detail: 'No songs chosen yet' })
  else if (!chordsChecked || !chords) items.push({ id: 'chords', label: 'Chord PDFs available', status: 'unknown', detail: chordsChecked ? 'The chords folder could not be read' : 'Checking the chords folder…' })
  else {
    const index = indexSheets(groupSheets([...chords]))
    // New CPP songs are typed in and may have no chord PDF yet; they still count.
    const missing = chosen.filter((f) => !findCandidates(index, val(f)))
    items.push(missing.length
      ? { id: 'chords', label: 'Chord PDFs available', status: 'attention', detail: `Missing for ${missing.map((f) => val(f)).join(', ')}` }
      : { id: 'chords', label: 'Chord PDFs available', status: 'ready', detail: `All ${chosen.length} found` })
  }
  items.push(s.bulletin ? { id: 'bulletin', label: 'Bulletin prepared', status: 'ready', detail: 'A bulletin is saved for this Sunday' } : { id: 'bulletin', label: 'Bulletin prepared', status: 'progress', detail: 'No bulletin saved yet' })
  items.push(schedule
    ? { id: 'sheet', label: 'Service Planning spreadsheet', status: schedule.cells.service_leader && schedule.cells.scripture_reader ? 'ready' : 'progress', detail: `Column ${schedule.column}${schedule.cells.service_leader && schedule.cells.scripture_reader ? ' has the leader and reader' : ' is missing a leader or reader'}` }
    : { id: 'sheet', label: 'Service Planning spreadsheet', status: 'unknown', detail: 'This date is not in the worksheet that was read' })
  if (liturgy) items.push({ id: 'lastsung', label: 'Last Sung synchronization', status: liturgy.sync === 'synced' ? 'ready' : liturgy.sync === 'attention' ? 'attention' : 'progress', detail: liturgy.sync === 'synced' ? 'Synchronized' : liturgy.sync === 'attention' ? 'Needs attention in Liturgy Planning' : 'Pending' })
  for (const [id, label] of [['kids-teacher', 'Kids Ministry Teacher'], ['kids-assistant', 'Kids Ministry Assistant'], ['kids-lesson', 'Kids Ministry lesson'], ['kids-food', 'Kids Ministry food']] as const)
    items.push({ id, label, status: 'unknown', detail: 'Kids Ministry is not live in ECCM Workspace yet' })

  const counted = items.filter((i) => i.status !== 'na' && i.status !== 'unknown')
  const percent = counted.length ? Math.round((counted.filter((i) => i.status === 'ready').length / counted.length) * 100) : null
  return { template, templateName: TEMPLATES[template]?.name ?? template, items, percent, label: (id: FieldId) => FIELDS[id]?.formLabel }
}
