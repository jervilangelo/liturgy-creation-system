import { BASELINE } from './layout'
import {
  plain,
  uid,
  type Binding,
  type BulletinDoc,
  type Element,
  type ImageElement,
  type LineElement,
  type Page,
  type Para,
  type TemplateId,
  type TextElement,
  type TextStyle,
} from './model'
import { DEFAULT_RECURRING, DOXOLOGY, type RecurringContent } from './defaults'
import { lyricsParagraphs, scriptureParagraphs, type Emphasis, type Verse } from './content'

/** Measured from Bulletin_OrdinarySunday.pdf (Canva): A2 landscape sheets of two A3 panels. */
export const ORDINARY = { w: 841.875, h: 1190.25, top: 1198.08 }
/** Measured from CPP_TEMPLATE.pdf: one A2 landscape sheet carrying the insert twice. */
export const CPP = { w: 841.89, h: 1190.55, top: 1190.55 }
export const FOLIO_BLUE = '#004aad'
export const REF_TEAL = '#345f66'
export const TEMPLATE_VERSION = 1

export const TEMPLATES: { id: TemplateId; name: string; available: boolean; note: string }[] = [
  { id: 'ordinary', name: 'Ordinary Sunday', available: true, note: 'Folded booklet: covers and ten pages' },
  { id: 'cpp', name: 'CPP Sunday', available: true, note: 'Song insert, two per sheet' },
  { id: 'communion', name: 'Communion Sunday', available: false, note: 'The Communion Sunday bulletin template is not available yet.' },
]

/** Liturgy Planning's own template for a date → the bulletin to suggest. Communion is never replaced. */
export const suggestTemplate = (liturgyTemplate: string): TemplateId =>
  liturgyTemplate === 'communion' ? 'communion' : liturgyTemplate === 'cpp' ? 'cpp' : 'ordinary'

export interface SongContent {
  title: string
  attribution: string
  lyrics: string
}
/** What a new bulletin is filled with: liturgy values, lyrics, Scripture and recurring content. */
export interface BulletinContent {
  date: string
  dateText: string
  /** Liturgy Planning's template: regular, communion, cpp or creed. */
  liturgyTemplate: string
  values: Record<string, string>
  songs: Record<string, SongContent>
  reading?: { reference: string; verses: Verse[]; translation: string; emphasis?: Emphasis }
  creed?: { name: string; text: string }
  recurring?: RecurringContent
}

const style = (o: Partial<TextStyle> = {}): TextStyle => ({
  font: 'charis',
  size: 19.5,
  color: '#000000',
  align: 'left',
  lineHeight: 1.2,
  paraSpacing: 0,
  letterSpacing: 0,
  columns: 1,
  columnGap: 24,
  fit: 'manual',
  minSize: 14,
  ...o,
})
/** A text box whose first baseline sits at `baseline` points from the page top. */
function text(o: {
  x: number
  baseline: number
  w: number
  h?: number
  value?: string
  paragraphs?: Para[]
  style?: Partial<TextStyle>
  bind?: Binding
  recurring?: boolean
  name?: string
}): TextElement {
  const s = style(o.style)
  return {
    id: uid(),
    type: 'text',
    x: o.x,
    y: o.baseline - BASELINE * s.size,
    w: o.w,
    h: o.h ?? s.size * s.lineHeight,
    paragraphs: o.paragraphs ?? plain(o.value ?? ''),
    style: s,
    base: s,
    bind: o.bind,
    recurring: o.recurring,
    locked: o.recurring,
    name: o.name,
  }
}
const bound = (key: string, value: string): Binding => ({ key, source: value })
const line = (x1: number, y: number, x2: number, width = 0.75, stroke = '#000000', recurring = true): LineElement => ({
  id: uid(),
  type: 'line',
  x: x1,
  y,
  w: x2 - x1,
  h: 0,
  stroke,
  width,
  recurring,
  locked: recurring,
})
const vline = (x: number, y1: number, y2: number, width = 0.75, stroke = '#000000'): LineElement => ({
  ...line(x, y1, x, width, stroke),
  h: y2 - y1,
})
const image = (src: string, x: number, y: number, w: number, h: number, name: string): ImageElement => ({
  id: uid(),
  type: 'image',
  src,
  x,
  y,
  w,
  h,
  name,
  recurring: true,
  locked: true,
})

// ---------- Front cover ----------

/** Order-of-worship rows exactly as on the reference cover; creed Sundays read the Creed. */
function coverRows(c: BulletinContent): [label: string, field: string | null, ref: string | null][] {
  const creed = c.liturgyTemplate === 'creed'
  return [
    ['Preparatory Song:', 'song1', 'song1'],
    ['Welcome and Announcement', null, null],
    ['Call to Worship and Prayer of Adoration:', 'callToWorship', null],
    ['Congregational Singing:', 'song2', 'song2'],
    ['', 'song3', 'song3'],
    ['Scripture Reading:', 'scriptureReading', null],
    ['Prayer of Confession', null, null],
    ['Congregational Singing:', 'song4', 'song4'],
    creed ? ['Congregational Reading of Creed:', 'creed', 'reading'] : ['Congregational Reading of Scripture:', 'congregationalReading', 'reading'],
    ['Prayer of Thanksgiving', null, null],
    ['Congregational Singing:', 'song5', 'song5'],
    ['Pastoral Prayer', null, null],
    ['Congregational Singing & Giving:', 'song6', 'song6'],
    ['Sermon Title:', 'sermonTitle', null],
    ['Sermon Passage:', 'sermon', null],
    ['Response Song:', 'song7', 'song7'],
    ['Moment of Silence and Reflection', null, null],
    ['Doxology', null, 'doxology'],
  ]
}

function frontCover(c: BulletinContent, r: RecurringContent): Page {
  const Y = (pdf: number) => ORDINARY.top - pdf
  const els: Element[] = [
    image('logo', 58, 33, 125, 125, 'ECC Manila logo'),
    vline(195.8, 49, 112, 1.2),
    text({
      x: 212.3,
      baseline: Y(1132.4),
      w: 557.5,
      h: 64,
      paragraphs: [{ runs: [{ text: r.quote.text + '  ' }, { text: r.quote.reference }] }],
      style: { size: 15.11, italic: true, align: 'justify', lineHeight: 1.4 },
      recurring: true,
      name: 'Church Scripture quotation',
    }),
    line(67, 145.9, 761, 1.5),
    text({ x: 67, baseline: Y(988.5), w: 694, value: 'ORDER OF WORSHIP', style: { size: 23, bold: true, align: 'center' }, recurring: true }),
    text({
      x: 67,
      baseline: Y(956.7),
      w: 694,
      value: `The Lord’s Day, ${c.dateText}`,
      style: { size: 19.09, align: 'center' },
      bind: bound('serviceDate', `The Lord’s Day, ${c.dateText}`),
      name: 'Service date',
    }),
  ]
  const rows = coverRows(c)
  const pitch = 33
  rows.forEach(([label, field, ref], i) => {
    const b = Y(883.5) + i * pitch
    if (label) els.push(text({ x: 69.7, baseline: b, w: 360, value: label, recurring: true }))
    if (field) {
      const v = c.values[field] ?? ''
      els.push(text({ x: 438.1, baseline: b, w: 300, value: v, style: { italic: true, fit: 'auto', minSize: 13 }, bind: bound(field, v), name: label || 'Congregational Singing' }))
    }
    if (ref)
      els.push(
        text({ x: 717.7, baseline: b, w: 40, value: '', style: { size: 18.99, italic: true, align: 'right', color: REF_TEAL }, bind: { key: 'pageref:' + ref, source: '' }, name: 'Page reference' }),
      )
    els.push(line(67, b + 8, 761))
  })
  const people: [string, string][] = [
    ['Preacher', 'preacher'],
    ['Service Leader', 'serviceLeader'],
    ['Music Leader', 'musicLead'],
    ['Scripture Reader', 'scriptureReader'],
  ]
  els.push(line(67, Y(224) - 25, 761))
  people.forEach(([label, field], i) => {
    const b = Y(224) + i * pitch
    const v = c.values[field] ?? ''
    els.push(text({ x: 69.7, baseline: b, w: 360, value: label, recurring: true }))
    els.push(text({ x: 438.1, baseline: b, w: 320, value: v, style: { italic: true }, bind: bound(field, v), name: label }))
    els.push(line(67, b + 8, 761))
  })
  els.push(
    text({ x: 67.9, baseline: Y(71.6), w: 695, h: 50, value: r.mission, style: { size: 18, italic: true, lineHeight: 1.37 }, recurring: true, name: 'Mission statement' }),
  )
  return { id: uid('p'), role: 'front', name: 'Front cover', elements: els }
}

// ---------- Back cover ----------

function backCover(r: RecurringContent): Page {
  const Y = (pdf: number) => ORDINARY.top - pdf
  const heading = (value: string, baseline: number) =>
    text({ x: 31, baseline, w: 770, value, style: { size: 24.99, bold: true, align: 'center' }, recurring: true })
  const els: Element[] = [heading('Announcement', Y(1123.2))]
  r.announcements.forEach((a, i) => {
    const b = Y(1066) + i * 40
    els.push(text({ x: 31, baseline: b, w: 520, value: a.what, style: { size: 20.51 }, recurring: true, name: 'Announcement' }))
    els.push(text({ x: 480, baseline: b, w: 320, value: a.when, style: { size: 20.51, align: 'right' }, recurring: true, name: 'Schedule' }))
    els.push(line(31, b + 18, 801))
  })
  els.push(heading('Sermon Schedule', Y(772)))
  const schedule = r.sermonSchedule.length ? r.sermonSchedule : [{ date: '', passage: '' }]
  schedule.forEach((s, i) => {
    const b = Y(707.1) + i * 40
    els.push(text({ x: 42.5, baseline: b, w: 360, value: s.date, style: { size: 20.51 }, name: 'Sermon date' }))
    els.push(text({ x: 440, baseline: b, w: 355, value: s.passage, style: { size: 20.51, align: 'right' }, name: 'Sermon passage' }))
    els.push(line(31, b + 18, 801))
  })
  els.push(heading('Giving Details', Y(479.4)))
  els.push(
    text({
      x: 44.5,
      baseline: Y(404.2),
      w: 560,
      paragraphs: [{ runs: [{ text: r.giving.bank + '  ' }, { text: r.giving.account }] }],
      style: { size: 20.27 },
      recurring: true,
      name: 'Giving details',
    }),
    text({ x: 44.5, baseline: Y(345.7), w: 560, value: r.giving.note, style: { size: 19.27, italic: true, align: 'center' }, recurring: true, name: 'Giving note' }),
    image('instapay', 629, 741, 174, 174, 'Giving QR code'),
    image('newcomer', 36, 920, 167, 167, 'New Comer QR code'),
    line(42, 926, 812),
    text({ x: 214, baseline: Y(243.1), w: 587.3, value: r.newcomer.heading, style: { size: 18.49, bold: true }, recurring: true, name: 'New Comer heading' }),
    text({
      x: 214,
      baseline: Y(215.7),
      w: 587.3,
      h: 105,
      paragraphs: [{ runs: [{ text: r.newcomer.body + ' ' }, { text: r.newcomer.email, underline: true }] }],
      style: { size: 18.49, italic: true, align: 'justify', lineHeight: 1.098 },
      recurring: true,
      name: 'New Comer Information',
    }),
    line(40, 1081, 812),
  )
  const contact = (x: number, baseline: number, value: string, name: string) =>
    text({ x, baseline, w: 340, value, style: { size: 16.99, italic: true }, recurring: true, name })
  els.push(
    contact(96.6, Y(88.3), r.contacts.phone, 'Phone'),
    contact(96.6, Y(59.8), r.contacts.email, 'Email'),
    contact(96.6, Y(31.3), r.contacts.sermons, 'Sermons'),
    contact(484.4, Y(86.8), r.contacts.facebook, 'Facebook'),
    contact(484.4, Y(59.8), r.contacts.address, 'Address'),
    contact(484.4, Y(32.8), r.contacts.website, 'Website'),
  )
  for (const [icon, x, b] of [
    ['icon:phone', 60, 88.3],
    ['icon:mail', 60, 59.8],
    ['icon:podcast', 60, 31.3],
    ['icon:facebook', 446, 86.8],
    ['icon:pin', 446, 59.8],
    ['icon:globe', 446, 32.8],
  ] as const)
    els.push(image(icon, x, Y(b) - 15, 19, 19, 'Contact icon'))
  return { id: uid('p'), role: 'back', name: 'Back cover', elements: els }
}

// ---------- Interior pages ----------

const SIDE = 45
const BODY_W = ORDINARY.w - SIDE * 2

function lyricsPage(slot: string, song: SongContent | undefined, name: string): Page {
  const s = song ?? { title: '', attribution: '', lyrics: '' }
  const Y = (pdf: number) => ORDINARY.top - pdf
  // As on the reference: with an author line the title sits lower and the lyrics follow it;
  // without one the title rises and the lyrics start sooner.
  const by = !!s.attribution.trim()
  const at = by ? { title: 1104.9, attribution: 1083.1, body: 1032.2 } : { title: 1137.6, attribution: 1115.8, body: 1087.4 }
  return {
    id: uid('p'),
    role: 'interior',
    content: slot,
    numbered: true,
    name,
    elements: [
      text({ x: SIDE, baseline: Y(at.title), w: BODY_W, value: s.title, style: { size: 26.99, bold: true, italic: true, align: 'center', fit: 'auto', minSize: 18 }, bind: bound('title:' + slot, s.title), name: 'Song title' }),
      text({ x: SIDE, baseline: Y(at.attribution), w: BODY_W, value: s.attribution, style: { size: 22.99, align: 'center' }, bind: bound('attribution:' + slot, s.attribution), name: 'Attribution' }),
      text({
        x: SIDE,
        baseline: Y(at.body),
        w: BODY_W,
        h: by ? 990 : 1045,
        paragraphs: lyricsParagraphs(s.lyrics),
        style: { size: 26.99, align: 'center', lineHeight: 0.945, fit: 'auto', minSize: 16 },
        bind: bound('lyrics:' + slot, s.lyrics),
        name: 'Lyrics',
      }),
    ],
  }
}

function readingPage(c: BulletinContent): Page {
  const Y = (pdf: number) => ORDINARY.top - pdf
  const creed = c.liturgyTemplate === 'creed' && c.creed
  const heading = creed ? 'Congregational Reading of Creed' : 'Congregational Reading of Scripture'
  const reference = creed ? c.creed!.name : c.reading ? `${c.reading.reference} (${c.reading.translation})` : c.values.congregationalReading ?? ''
  const body: Para[] = creed ? plain(c.creed!.text) : c.reading ? scriptureParagraphs(c.reading.verses, c.reading.emphasis) : []
  return {
    id: uid('p'),
    role: 'interior',
    content: 'reading',
    numbered: true,
    name: heading,
    elements: [
      text({ x: SIDE, baseline: Y(1085), w: BODY_W, value: heading, style: { size: 25.99, bold: true, italic: true, align: 'center' }, recurring: true }),
      text({ x: SIDE, baseline: Y(1039.3), w: BODY_W, value: reference, style: { size: 25.99, bold: true, italic: true, align: 'center' }, bind: bound('readingRef', reference), name: 'Reference' }),
      text({
        x: 42.4,
        baseline: Y(944.3),
        w: 757,
        h: 900,
        paragraphs: body,
        style: { size: 25.99, lineHeight: 1.183, paraSpacing: 30.7, columns: creed ? 1 : 2, columnGap: 28, fit: 'auto', minSize: 16 },
        bind: bound(creed ? 'creedText' : 'scripture', creed ? c.creed!.text : body.map((p) => p.runs.map((r) => r.text).join('')).join('\n')),
        name: creed ? 'Creed' : 'Scripture',
      }),
    ],
  }
}

function notesPage(): Page {
  return {
    id: uid('p'),
    role: 'interior',
    content: 'notes',
    numbered: true,
    name: 'Notes',
    elements: [
      text({ x: SIDE, baseline: 108, w: BODY_W, value: 'Notes', style: { size: 25.99, bold: true, align: 'center' }, recurring: true }),
      { id: uid(), type: 'rules', x: 49, y: 170, w: 743, h: 940, spacing: 33.6, stroke: '#c0c0c0', width: 0.75, recurring: true, locked: true },
    ],
  }
}

function responsePage(song: SongContent | undefined): Page {
  const page = lyricsPage('song7', song, 'Response Song and Doxology')
  const lyrics = page.elements[2] as TextElement
  lyrics.h = 760
  page.elements.push(
    line(16, 1008, 826, 0.75, '#bfbfbf'),
    text({ x: 58, baseline: 1048, w: 700, value: 'Doxology', style: { size: 25.99, bold: true }, recurring: true }),
    text({ x: 58, baseline: 1085, w: 720, h: 80, value: DOXOLOGY, style: { size: 23, lineHeight: 0.86 }, recurring: true, name: 'Doxology' }),
  )
  page.content = 'song7'
  return page
}

function ordinary(c: BulletinContent): BulletinDoc {
  const r = c.recurring ?? DEFAULT_RECURRING
  const song = (slot: string, name: string) => lyricsPage(slot, c.songs[slot], name)
  return {
    templateId: 'ordinary',
    templateVersion: TEMPLATE_VERSION,
    serviceDate: c.date,
    pageSize: { w: ORDINARY.w, h: ORDINARY.h },
    imposition: 'booklet',
    pages: [
      frontCover(c, r),
      song('song1', 'Preparatory Song'),
      song('song2', 'Congregational Singing'),
      song('song3', 'Congregational Singing'),
      song('song4', 'Confession Song'),
      readingPage(c),
      song('song5', 'Thanksgiving Song'),
      song('song6', 'Congregational Singing & Giving'),
      notesPage(),
      notesPage(),
      responsePage(c.songs.song7),
      backCover(r),
    ],
  }
}

// ---------- CPP insert ----------

function cpp(c: BulletinContent): BulletinDoc {
  const Y = (pdf: number) => CPP.top - pdf
  const column = (slot: string, x: number, width: number): Element[] => {
    const s = c.songs[slot] ?? { title: c.values[slot] ?? '', attribution: '', lyrics: '' }
    return [
      text({ x, baseline: Y(1138.4), w: width, value: s.title, style: { size: 25, bold: true, italic: true, fit: 'auto', minSize: 16 }, bind: bound('title:' + slot, s.title), name: 'Song title' }),
      text({ x, baseline: Y(1118.1), w: width, value: s.attribution, style: { size: 22 }, bind: bound('attribution:' + slot, s.attribution), name: 'Attribution' }),
      text({
        x,
        baseline: Y(1074.6),
        w: width,
        h: 1050,
        paragraphs: lyricsParagraphs(s.lyrics),
        // 22.6 rather than Canva's 23: Canva kerns, the PDF does not, so this keeps the reference line breaks.
        style: { size: 22.6, lineHeight: 0.963, fit: 'auto', minSize: 14 },
        bind: bound('lyrics:' + slot, s.lyrics),
        name: 'Lyrics',
      }),
    ]
  }
  return {
    templateId: 'cpp',
    templateVersion: TEMPLATE_VERSION,
    serviceDate: c.date,
    pageSize: { w: CPP.w, h: CPP.h },
    imposition: 'two-up',
    pages: [
      {
        id: uid('p'),
        role: 'insert',
        content: 'cpp',
        name: 'CPP songs',
        elements: [...column('cppSong1', 15.3, 374), vline(390.6, 117.6, 911.8, 0.75, '#7f7f7f'), ...column('cppSong2', 404.7, 434)],
      },
    ],
  }
}

export function createBulletin(templateId: TemplateId, content: BulletinContent): BulletinDoc {
  if (templateId === 'communion') throw new Error('The Communion Sunday bulletin template is not available yet.')
  return templateId === 'cpp' ? cpp(content) : ordinary(content)
}

/** A page added in the editor, by kind. */
export function newPage(kind: 'blank' | 'notes' | 'lyrics' | 'scripture'): Page {
  if (kind === 'notes') return notesPage()
  if (kind === 'lyrics') return { ...lyricsPage('extra', undefined, 'Lyrics'), content: undefined }
  if (kind === 'scripture') {
    const p = readingPage({ date: '', dateText: '', liturgyTemplate: 'regular', values: {}, songs: {} })
    return { ...p, content: undefined, name: 'Scripture' }
  }
  return { id: uid('p'), role: 'interior', numbered: true, name: 'Blank page', elements: [] }
}
