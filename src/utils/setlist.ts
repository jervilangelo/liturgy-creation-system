import { TEMPLATES } from '../config/templates'
import type { FieldId, FieldValues, TemplateId } from '../types/liturgy'

/** Song Preview's positions, named as the service uses them. */
export const SONG_POSITION: Partial<Record<FieldId, string>> = {
  song1: 'Preparatory Song',
  song2: 'Congregational Song 1',
  song3: 'Congregational Song 2',
  song4: 'Song of Confession',
  song5: 'Song of Thanksgiving',
  song6: 'Song Before Sermon',
  song7: 'Response Song',
  cppSong1: 'CPP Song 1',
  cppSong2: 'CPP Song 2',
}

export interface SetlistItem {
  /** The field, or "communion" for the template's fixed Communion Song. */
  slot: FieldId | 'communion'
  position: string
  title: string
  /** A CPP song typed in as new or reintroduced (not necessarily in the SongList). */
  cpp?: 'new' | 'reintroduced'
}

/**
 * The selected songs for a date in liturgical order: only the active template's song fields, only
 * filled ones, plus the template's fixed Communion Song. It reads the live draft, so it follows
 * every selection, removal, date or template change, including another planner's.
 */
export function setlist(templateId: TemplateId, values: FieldValues): SetlistItem[] {
  const template = TEMPLATES[templateId]
  if (!template) return []
  const out: SetlistItem[] = []
  for (const block of template.blocks) {
    for (const line of block.lines) {
      if (line.type === 'field' && SONG_POSITION[line.field]) {
        const title = (values[line.field] ?? '').trim()
        if (!title) continue
        const mode = line.field === 'cppSong1' ? values.cppSong1Mode : line.field === 'cppSong2' ? values.cppSong2Mode : undefined
        out.push({ slot: line.field, position: SONG_POSITION[line.field]!, title, ...(mode ? { cpp: mode === 'new' ? ('new' as const) : ('reintroduced' as const) } : {}) })
      } else if (line.type === 'fixed') {
        const m = /^Communion Song:\s*(.+)$/i.exec(line.text)
        if (m) out.push({ slot: 'communion', position: 'Communion Song', title: m[1].trim() })
      }
    }
  }
  return out
}
