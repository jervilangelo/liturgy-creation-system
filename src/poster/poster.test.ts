import { describe, expect, it } from 'vitest'
import { TEMPLATES } from '../config/templates'
import type { FieldValues } from '../types/liturgy'
import { POSTER } from './config'
import { buildPosterContent } from './content'
import { layoutPoster, type Measure } from './layout'

const values: FieldValues = {
  song1: 'GOD REST YE MERRY GENTLEMEN',
  callToWorship: 'Psalm 91:1',
  song2: 'THERE IS A HIGHER THRONE',
  song3: 'CHRIST THE TRUE AND BETTER ADAM',
  scriptureReading: 'Hebrews 7',
  song4: 'COME, YE SINNERS, POOR AND NEEDY',
  congregationalReading: 'Matthew 7:12-20',
  creed: 'Apostles Creed',
  song5: 'TO HIM WHO IS ABLE',
  song6: 'BEFORE THE THRONE OF GOD ABOVE',
  sermon: 'Nehemiah 13',
  song7: 'COME THOU LONG EXPECTED JESUS',
  preacher: 'Pastor Kim Castardo',
  serviceLeader: 'Deacon John Paul Tolin',
  musicLead: 'Bro. Eder Gayondato',
  scriptureReader: 'Bro. Elbert Lloveras',
  pastoralPrayer: 'Pastor Mark Casas',
  communionFencing: 'Pastor Roseman Natunay',
  exhortation: 'Deacon JP Tolin',
  cppSong1: 'O CHURCH ARISE',
  cppSong2: 'SPEAK O LORD',
}

const text = (template: keyof typeof TEMPLATES) =>
  buildPosterContent(TEMPLATES[template], '2026-12-20', values).items.map((i) =>
    i.kind === 'gap' ? '' : i.kind === 'bullet' ? `• ${i.text}` : i.text,
  )

describe('poster content', () => {
  it('matches the Regular Sunday poster structure', () => {
    expect(buildPosterContent(TEMPLATES.regular, '2026-12-20', values).date).toBe('December 20 2026')
    expect(text('regular')).toEqual([
      'Preparatory Song: God Rest Ye Merry Gentlemen',
      'Welcome and Announcement',
      'Call to Worship and Prayer of Adoration: Psalm 91:1',
      '• There is A Higher Throne',
      '• Christ the True and Better Adam',
      'Scripture Reading: Hebrews 7',
      'Prayer of Confession',
      '• Come, Ye Sinners, Poor and Needy',
      'Congregational Reading of Scripture: Matthew 7:12-20',
      'Prayer of Thanksgiving',
      '• To Him Who is Able',
      'Pastoral Prayer',
      '• Before the Throne of God Above',
      'Sermon Passage: Nehemiah 13',
      'Response Song: Come Thou Long Expected Jesus',
      'Benediction',
      'Moment of Silence and Reflection',
      'Doxology',
      '',
      'Preacher: Pastor Kim Castardo',
      'Service Leader: Deacon John Paul Tolin',
      'Music Leader: Bro. Eder Gayondato',
      'Scripture Reader: Bro. Elbert Lloveras',
    ])
  })

  it('follows the Communion Sunday order: Scripture Reading restored, Pastoral Prayer kept, the Communion Song under Communion Proper', () => {
    const t = text('communion')
    expect(t.join('\n')).not.toMatch(/Communion Fencing|Pastoral Prayer:/)
    expect(t.indexOf('Scripture Reading: Hebrews 7')).toBeGreaterThan(t.indexOf('Call to Worship and Prayer of Adoration: Psalm 91:1'))
    expect(t.indexOf('Scripture Reading: Hebrews 7')).toBeLessThan(t.indexOf('Prayer of Confession'))
    expect(t[t.indexOf('Pastoral Prayer') + 1]).toMatch(/^• /)
    expect(t.slice(t.indexOf('Response Song: Come Thou Long Expected Jesus'), t.indexOf('Benediction'))).toEqual([
      'Response Song: Come Thou Long Expected Jesus',
      'Communion Proper',
      '• Behold The Lamb',
    ])
    expect(t.slice(t.indexOf(''))).toEqual([
      '',
      'Preacher: Pastor Kim Castardo',
      'Service Leader: Deacon John Paul Tolin',
      'Music Leader: Bro. Eder Gayondato',
      'Scripture Reader: Bro. Elbert Lloveras',
    ])
  })

  it('keeps both CPP songs after Doxology and omits Exhortation', () => {
    const t = text('cpp')
    expect(t.slice(t.indexOf('Doxology'), t.indexOf(''))).toEqual([
      'Doxology',
      'Congregational Prayer and Praise',
      '• O Church Arise',
      '• Speak O Lord',
    ])
    expect(t.join('\n')).not.toContain('Exhortation')
    expect(t).toContain('Pastoral Prayer')
  })

  it('Creed: Congregational Reading of Creed replaces the Scripture reading', () => {
    const t = text('creed')
    expect(t).toContain('Congregational Reading of Creed: Apostles Creed')
    expect(t.join('\n')).not.toContain('Congregational Reading of Scripture')
    expect(t.join('\n')).not.toMatch(/Communion|Exhortation|Congregational Prayer and Praise/)
  })

  it('shows the guest preacher by name', () => {
    const t = buildPosterContent(TEMPLATES.creed, '2026-12-20', { ...values, preacher: 'Guest Preacher (Custom)', guestPreacher: 'Rev. Juan Dela Cruz' })
    expect(t.items).toContainEqual({ kind: 'line', text: 'Preacher: Rev. Juan Dela Cruz' })
  })

  it('leaves empty songs out and keeps labels for empty values', () => {
    const t = buildPosterContent(TEMPLATES.regular, '2026-12-20', {}).items
    expect(t.some((i) => i.kind === 'bullet')).toBe(false)
    expect(t[0]).toEqual({ kind: 'line', text: 'Preparatory Song:' })
  })
})

// A deterministic stand-in for canvas measureText: 0.5 em per character.
const measure: Measure = (s, font) => s.length * Number(/ ([\d.]+)px /.exec(font)![1]) * 0.5

describe('poster layout', () => {
  it('keeps the design size for the Regular poster', () => {
    const l = layoutPoster(buildPosterContent(TEMPLATES.regular, '2026-12-20', values), measure)
    expect(l.body.size).toBe(POSTER.body.size)
    expect(l.readable).toBe(true)
    expect(l.body.runs[0]).toMatchObject({ x: POSTER.body.left, baseline: POSTER.body.firstBaseline })
    expect(l.date.x + measure('December 20 2026', l.date.font)).toBeCloseTo(POSTER.date.right)
  })

  it('shrinks longer liturgies so every line stays inside the safe area and clear of the logo', () => {
    for (const id of ['communion', 'cpp', 'creed'] as const) {
      const l = layoutPoster(buildPosterContent(TEMPLATES[id], '2026-12-20', values), measure)
      expect(l.overflow).toBe(false)
      for (const r of l.body.runs) {
        expect(r.baseline + l.body.size * 0.28).toBeLessThanOrEqual(POSTER.body.bottom)
        const right = r.x + measure(r.text, l.body.font)
        if (r.baseline + l.body.size * 0.3 > POSTER.logo.top) expect(right).toBeLessThanOrEqual(POSTER.logo.clearX)
        else expect(right).toBeLessThanOrEqual(POSTER.body.right)
      }
    }
  })

  it('wraps long titles and passages without dropping any words', () => {
    const long = {
      ...values,
      song2: 'A VERY LONG SONG TITLE THAT GOES ON AND ON ABOUT THE GREAT AND GLORIOUS LOVE OF GOD IN CHRIST JESUS OUR LORD',
      sermon: 'Nehemiah 13:1-31; Psalm 119:1-176; Romans 8:1-39; Ephesians 2:1-22; Hebrews 11:1-40',
    }
    const content = buildPosterContent(TEMPLATES.cpp, '2026-12-20', long)
    const l = layoutPoster(content, measure)
    const all = l.body.runs.map((r) => r.text).join(' ')
    for (const item of content.items) if (item.kind !== 'gap') for (const w of item.text.split(' ')) expect(all).toContain(w)
    const bulletRuns = l.body.runs.filter((r) => r.bullet)
    expect(bulletRuns.length).toBe(content.items.filter((i) => i.kind === 'bullet').length)
  })

  it('flags content too long to read comfortably', () => {
    const many = { ...values, sermon: Array.from({ length: 60 }, (_, i) => `Psalm ${i + 1}`).join('; ') }
    const l = layoutPoster(buildPosterContent(TEMPLATES.cpp, '2026-12-20', many), measure)
    expect(l.readable).toBe(false)
  })
})
