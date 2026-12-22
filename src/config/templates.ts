import type {
  FieldDefinition,
  FieldId,
  LiturgyTemplate,
  TemplateBlock,
  TemplateId,
  TemplateLine,
} from '../types/liturgy'

/** Every editable value, defined once. Templates reference these by id. */
export const FIELDS: Record<FieldId, FieldDefinition> = {
  song1: { id: 'song1', formLabel: 'Preparatory Song', kind: 'song' },
  callToWorship: { id: 'callToWorship', formLabel: 'Call to Worship', kind: 'text', placeholder: 'Passage', scripture: true },
  song2: { id: 'song2', formLabel: 'Congregational Singing', hint: 'Song 2', kind: 'song' },
  song3: { id: 'song3', formLabel: 'Congregational Singing', hint: 'Song 3', kind: 'song' },
  scriptureReading: { id: 'scriptureReading', formLabel: 'Scripture Reading', kind: 'text', placeholder: 'Passage', scripture: true },
  song4: { id: 'song4', formLabel: 'Congregational Singing', hint: 'Song 4', role: 'Confession Song', kind: 'song' },
  congregationalReading: {
    id: 'congregationalReading',
    formLabel: 'Congregational Reading of Scripture',
    kind: 'text',
    placeholder: 'Passage',
    scripture: true,
  },
  creed: { id: 'creed', formLabel: 'Congregational Reading of Creed', kind: 'select', list: 'creed' },
  song5: { id: 'song5', formLabel: 'Congregational Singing', hint: 'Song 5', role: 'Thanksgiving Song', kind: 'song' },
  song6: { id: 'song6', formLabel: 'Congregational Singing', hint: 'Song 6', role: 'Anticipatory Song', kind: 'song' },
  sermon: { id: 'sermon', formLabel: 'Sermon', hint: 'Passage', kind: 'text', placeholder: 'Passage', scripture: true },
  song7: { id: 'song7', formLabel: 'Response Song', kind: 'song' },
  serviceLeader: { id: 'serviceLeader', formLabel: 'Service Leader', kind: 'select', list: 'serviceLeader' },
  pastoralPrayer: { id: 'pastoralPrayer', formLabel: 'Pastoral Prayer', kind: 'select', list: 'pastoralPrayer' },
  communionFencing: { id: 'communionFencing', formLabel: 'Communion Fencing', kind: 'select', list: 'communionFencing' },
  scriptureReader: { id: 'scriptureReader', formLabel: 'Scripture Reader', kind: 'select', list: 'scriptureReader' },
  musicLead: { id: 'musicLead', formLabel: 'Music Lead', kind: 'select', list: 'musicLead' },
  preacher: { id: 'preacher', formLabel: 'Preacher', kind: 'select', list: 'preacher' },
  guestPreacher: { id: 'guestPreacher', formLabel: 'Guest preacher', kind: 'text', placeholder: 'Full name and title, e.g. Rev. Juan Dela Cruz' },
  exhortation: { id: 'exhortation', formLabel: 'Exhortation', kind: 'select', list: 'exhortation' },
  cppSong1: { id: 'cppSong1', formLabel: 'Congregational Singing', hint: 'CPP Song 1', kind: 'song' },
  cppSong2: { id: 'cppSong2', formLabel: 'Congregational Singing', hint: 'CPP Song 2', kind: 'song' },
  cppSong1Mode: { id: 'cppSong1Mode', formLabel: 'CPP Song 1 type', kind: 'select' },
  cppSong2Mode: { id: 'cppSong2Mode', formLabel: 'CPP Song 2 type', kind: 'select' },
}

const field = (label: string, id: FieldId): TemplateLine => ({ type: 'field', label, field: id })
const fixed = (text: string): TemplateLine => ({ type: 'fixed', text })
const date: TemplateLine = { type: 'date' }

/* Paragraphs shared by all three templates. */
const opening: TemplateBlock = {
  lines: [
    date,
    field('Preparatory Song', 'song1'),
    field('Call to Worship', 'callToWorship'),
    field('Congregational Singing', 'song2'),
    field('Congregational Singing', 'song3'),
  ],
}
const pastoralPrayer: TemplateBlock = {
  lines: [fixed('Pastoral Prayer'), field('Congregational Singing', 'song6')],
}
const sermon: TemplateBlock = {
  lines: [field('Sermon', 'sermon'), field('Response Song', 'song7')],
}
const preacher = field('Preacher', 'preacher')

const standardAssignments: TemplateBlock = {
  assignments: true,
  lines: [
    preacher,
    field('Service Leader', 'serviceLeader'),
    field('Scripture Reader', 'scriptureReader'),
    field('Music Lead', 'musicLead'),
  ],
}

const regularMiddle: TemplateBlock = {
  lines: [
    field('Scripture Reading', 'scriptureReading'),
    fixed('Prayer of Confession'),
    field('Congregational Singing', 'song4'),
    field('Congregational Reading of Scripture', 'congregationalReading'),
    fixed('Prayer of Thanksgiving'),
    field('Congregational Singing', 'song5'),
  ],
}

export const TEMPLATES: Record<TemplateId, LiturgyTemplate> = {
  regular: {
    id: 'regular',
    name: 'Regular Sunday',
    description: 'Third Sunday, and the fourth in five-Sunday months',
    blocks: [
      opening,
      regularMiddle,
      pastoralPrayer,
      sermon,
      standardAssignments,
    ],
  },
  cpp: {
    id: 'cpp',
    name: 'Second Sunday — Congregational Prayer and Praise',
    description: 'Second Sunday of the month',
    blocks: [
      opening,
      regularMiddle,
      pastoralPrayer,
      sermon,
      standardAssignments,
      {
        cpp: true,
        lines: [
          fixed('Congregational Prayer and Praise'),
          field('Exhortation', 'exhortation'),
          field('Congregational Singing', 'cppSong1'),
          field('Congregational Singing', 'cppSong2'),
        ],
      },
    ],
  },
  communion: {
    id: 'communion',
    name: 'First Sunday — Communion',
    description: 'First Sunday of the month',
    // Follows the church's Communion Sunday Order of Worship (December 6, 2026 poster): Scripture
    // Reading after the first two songs and before Prayer of Confession; Congregational Reading of
    // Scripture after the Confession Song; Communion Proper after the Response Song.
    blocks: [
      {
        lines: [
          date,
          field('Preparatory Song', 'song1'),
          fixed('Welcome and Announcement'),
          field('Call to Worship and Prayer of Adoration', 'callToWorship'),
          field('Congregational Singing', 'song2'),
          field('Congregational Singing', 'song3'),
        ],
      },
      {
        lines: [
          field('Scripture Reading', 'scriptureReading'),
          fixed('Prayer of Confession'),
          field('Congregational Singing', 'song4'),
          field('Congregational Reading of Scripture', 'congregationalReading'),
          fixed('Prayer of Thanksgiving'),
          field('Congregational Singing', 'song5'),
        ],
      },
      pastoralPrayer,
      { lines: [field('Sermon Passage', 'sermon'), field('Response Song', 'song7')] },
      {
        lines: [
          fixed('Communion Proper'),
          fixed('Communion Song: Behold The Lamb'),
          fixed('Benediction'),
          fixed('Moment of Silence and Reflection'),
          fixed('Doxology'),
        ],
      },
      {
        assignments: true,
        lines: [
          preacher,
          field('Service Leader', 'serviceLeader'),
          field('Music Leader', 'musicLead'),
          field('Scripture Reader', 'scriptureReader'),
          field('Pastoral Prayer', 'pastoralPrayer'),
          field('Communion Fencing', 'communionFencing'),
        ],
      },
    ],
  },
  creed: {
    id: 'creed',
    name: 'Last Sunday — Creed Reading',
    description: 'Last Sunday of the month',
    blocks: [
      opening,
      {
        lines: [
          field('Scripture Reading', 'scriptureReading'),
          fixed('Prayer of Confession'),
          field('Congregational Singing', 'song4'),
          field('Congregational Reading of Creed', 'creed'),
          fixed('Prayer of Thanksgiving'),
          field('Congregational Singing', 'song5'),
        ],
      },
      pastoralPrayer,
      sermon,
      standardAssignments,
    ],
  },
}

export const TEMPLATE_ORDER: TemplateId[] = ['regular', 'communion', 'cpp', 'creed']

/** The editable fields a template uses, in liturgy order. */
export function templateFields(template: LiturgyTemplate): FieldId[] {
  return template.blocks.flatMap((block) =>
    block.lines.flatMap((line) => (line.type === 'field' ? [line.field] : [])),
  )
}
