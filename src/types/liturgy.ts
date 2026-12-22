export type TemplateId = 'regular' | 'communion' | 'cpp' | 'creed'

export type FieldId =
  | 'song1'
  | 'callToWorship'
  | 'song2'
  | 'song3'
  | 'scriptureReading'
  | 'song4'
  | 'congregationalReading'
  | 'creed'
  | 'song5'
  | 'song6'
  | 'sermon'
  | 'song7'
  | 'serviceLeader'
  | 'pastoralPrayer'
  | 'communionFencing'
  | 'scriptureReader'
  | 'musicLead'
  | 'exhortation'
  | 'preacher'
  /** The guest's name and title when Preacher is "Guest Preacher (Custom)". Not a template line. */
  | 'guestPreacher'
  | 'cppSong1'
  | 'cppSong2'
  /** 'new' when the CPP song is typed in; otherwise it is chosen from the SongList. */
  | 'cppSong1Mode'
  | 'cppSong2Mode'

export type ListId =
  | 'serviceLeader'
  | 'scriptureReader'
  | 'musicLead'
  | 'pastoralPrayer'
  | 'communionFencing'
  | 'creed'
  | 'exhortation'
  | 'preacher'

export interface FieldDefinition {
  id: FieldId
  /** Label shown above the input in the form. */
  formLabel: string
  /** Optional hint shown beside the label, e.g. "Song 2". */
  hint?: string
  /** The song's liturgical role, shown muted in the form only, e.g. "Confession Song". */
  role?: string
  kind: 'text' | 'select' | 'song'
  /** For selects: which list of values to offer. */
  list?: ListId
  placeholder?: string
  /** A Scripture reference that can be opened in the passage viewer. */
  scripture?: boolean
}

/** One line of a liturgy template. */
export type TemplateLine =
  | { type: 'date' }
  | { type: 'field'; label: string; field: FieldId }
  | { type: 'fixed'; text: string }

/** A paragraph of lines; paragraphs are separated by one blank line. */
export interface TemplateBlock {
  /** Marks the service-assignment paragraph so the form can group it. */
  assignments?: boolean
  /** Marks the Congregational Prayer and Praise paragraph (second Sundays). */
  cpp?: boolean
  lines: TemplateLine[]
}

export interface LiturgyTemplate {
  id: TemplateId
  name: string
  description: string
  blocks: TemplateBlock[]
}

export type FieldValues = Partial<Record<FieldId, string>>

export interface LiturgyDraft {
  /** ISO date, YYYY-MM-DD. */
  date: string
  templateId: TemplateId
  /** True when the template was picked by hand instead of from the date. */
  templateOverridden: boolean
  values: FieldValues
}
