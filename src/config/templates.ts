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
  song1: { id: 'song1', formLabel: 'Preparatory Song', kind: 'text', placeholder: 'Song title' },
  callToWorship: { id: 'callToWorship', formLabel: 'Call to Worship', kind: 'text', placeholder: 'Passage' },
  song2: { id: 'song2', formLabel: 'Congregational Singing', hint: 'Song 2', kind: 'text', placeholder: 'Song title' },
  song3: { id: 'song3', formLabel: 'Congregational Singing', hint: 'Song 3', kind: 'text', placeholder: 'Song title' },
  scriptureReading: { id: 'scriptureReading', formLabel: 'Scripture Reading', kind: 'text', placeholder: 'Passage' },
  song4: { id: 'song4', formLabel: 'Congregational Singing', hint: 'Song 4', kind: 'text', placeholder: 'Song title' },
  congregationalReading: {
    id: 'congregationalReading',
    formLabel: 'Congregational Reading of Scripture',
    kind: 'text',
    placeholder: 'Passage',
  },
  creed: { id: 'creed', formLabel: 'Congregational Reading of Creed', kind: 'select', list: 'creed' },
  song5: { id: 'song5', formLabel: 'Congregational Singing', hint: 'Song 5', kind: 'text', placeholder: 'Song title' },
  song6: { id: 'song6', formLabel: 'Congregational Singing', hint: 'Song 6', kind: 'text', placeholder: 'Song title' },
  sermon: { id: 'sermon', formLabel: 'Sermon', hint: 'Passage', kind: 'text', placeholder: 'Passage' },
  song7: { id: 'song7', formLabel: 'Response Song', kind: 'text', placeholder: 'Song title' },
  serviceLeader: { id: 'serviceLeader', formLabel: 'Service Leader', kind: 'select', list: 'serviceLeader' },
  pastoralPrayer: { id: 'pastoralPrayer', formLabel: 'Pastoral Prayer', kind: 'select', list: 'pastoralPrayer' },
  communionFencing: { id: 'communionFencing', formLabel: 'Communion Fencing', kind: 'select', list: 'communionFencing' },
  scriptureReader: { id: 'scriptureReader', formLabel: 'Scripture Reader', kind: 'select', list: 'scriptureReader' },
  musicLead: { id: 'musicLead', formLabel: 'Music Lead', kind: 'select', list: 'musicLead' },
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
const standardAssignments: TemplateBlock = {
  assignments: true,
  lines: [
    field('Service Leader', 'serviceLeader'),
    field('Scripture Reader', 'scriptureReader'),
    field('Music Lead', 'musicLead'),
  ],
}

export const TEMPLATES: Record<TemplateId, LiturgyTemplate> = {
  regular: {
    id: 'regular',
    name: 'Regular Sunday',
    description: 'Sundays between the first and last of the month',
    blocks: [
      opening,
      {
        lines: [
          field('Scripture Reading', 'scriptureReading'),
          fixed('Prayer of Confession:'),
          field('Congregational Singing', 'song4'),
          field('Congregational Reading of Scripture', 'congregationalReading'),
          fixed('Prayer of Thanksgiving'),
          field('Congregational Singing', 'song5'),
        ],
      },
      pastoralPrayer,
      sermon,
      standardAssignments,
    ],
  },
  communion: {
    id: 'communion',
    name: 'First Sunday — Communion',
    description: 'First Sunday of the month',
    blocks: [
      opening,
      {
        lines: [
          fixed('Prayer of Confession:'),
          field('Congregational Singing', 'song4'),
          field('Congregational Reading of Scripture', 'congregationalReading'),
          fixed('Prayer of Thanksgiving'),
          field('Congregational Singing', 'song5'),
        ],
      },
      pastoralPrayer,
      sermon,
      { lines: [fixed('Communion Proper'), fixed('Communion Song: Behold The Lamb')] },
      {
        assignments: true,
        lines: [
          field('Service Leader', 'serviceLeader'),
          field('Pastoral Prayer', 'pastoralPrayer'),
          field('Communion Fencing', 'communionFencing'),
          field('Scripture Reader', 'scriptureReader'),
          field('Music Lead', 'musicLead'),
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
          fixed('Prayer of Confession:'),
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

export const TEMPLATE_ORDER: TemplateId[] = ['regular', 'communion', 'creed']

/** The editable fields a template uses, in liturgy order. */
export function templateFields(template: LiturgyTemplate): FieldId[] {
  return template.blocks.flatMap((block) =>
    block.lines.flatMap((line) => (line.type === 'field' ? [line.field] : [])),
  )
}
