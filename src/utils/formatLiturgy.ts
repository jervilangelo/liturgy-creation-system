import { displaySongTitle } from '../../shared/songs'
import { FIELDS, templateFields } from '../config/templates'
import { isNewSong, resolvedValue } from './fieldValues'
import type { FieldValues, LiturgyTemplate, TemplateLine } from '../types/liturgy'
import { formatServiceDate } from './dateUtils'

export interface RenderedLine {
  text: string
  /** True for a field line whose value is still empty. */
  empty: boolean
}

function renderLine(line: TemplateLine, date: string, values: FieldValues): RenderedLine {
  switch (line.type) {
    case 'date': {
      const text = formatServiceDate(date)
      return { text, empty: text === '' }
    }
    case 'fixed':
      return { text: line.text, empty: false }
    case 'field': {
      const raw = resolvedValue(line.field, values)
      const value = raw && FIELDS[line.field].kind === 'song' && !isNewSong(line.field, values) ? displaySongTitle(raw) : raw
      return { text: value ? `${line.label}: ${value}` : `${line.label}:`, empty: !value }
    }
  }
}

/**
 * The single source of the liturgy's text: paragraphs of lines.
 * The preview renders this structure; the clipboard joins it into plain text.
 */
export function renderLiturgy(template: LiturgyTemplate, date: string, values: FieldValues): RenderedLine[][] {
  return template.blocks.map((block) => block.lines.map((line) => renderLine(line, date, values)))
}

/** Plain text, one line per element, one blank line between paragraphs. */
export function formatLiturgy(template: LiturgyTemplate, date: string, values: FieldValues): string {
  return renderLiturgy(template, date, values)
    .map((block) => block.map((line) => line.text).join('\n'))
    .join('\n\n')
}

export function completion(template: LiturgyTemplate, values: FieldValues) {
  const fields = templateFields(template)
  const filled = fields.filter((id) => resolvedValue(id, values) !== '').length
  return { filled, total: fields.length }
}
