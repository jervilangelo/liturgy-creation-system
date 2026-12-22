import { describe, expect, it } from 'vitest'
import { LISTS } from '../config/assignments'
import { TEMPLATES, templateFields } from '../config/templates'
import type { FieldValues } from '../types/liturgy'
import { completion, formatLiturgy } from './formatLiturgy'

const values: FieldValues = {
  song1: 'S1',
  callToWorship: 'P-call',
  song2: 'S2',
  song3: 'S3',
  scriptureReading: 'P-reading',
  song4: 'S4',
  congregationalReading: 'P-congregational',
  creed: 'Nicene Creed',
  song5: 'S5',
  song6: 'S6',
  sermon: 'P-sermon',
  song7: 'S7',
  serviceLeader: 'Bro. Eder Gayondato',
  pastoralPrayer: 'Pastor Mark Casas',
  communionFencing: 'Pastor Kim Castardo',
  scriptureReader: 'Bro. Abbey Chavez',
  musicLead: 'Bro. Jherwin Gadaingan',
  exhortation: 'Deacon JP Tolin',
  preacher: 'Pastor Kim Castardo',
  cppSong1: 'C1',
  cppSong2: 'C2',
}

/** The supplied templates, with each {placeholder} replaced by the sample value. */
const EXPECTED = {
  regular: `December 20, 2026
Preparatory Song: S1
Call to Worship: P-call
Congregational Singing: S2
Congregational Singing: S3

Scripture Reading: P-reading
Prayer of Confession
Congregational Singing: S4
Congregational Reading of Scripture: P-congregational
Prayer of Thanksgiving
Congregational Singing: S5

Pastoral Prayer
Congregational Singing: S6

Sermon: P-sermon
Response Song: S7

Preacher: Pastor Kim Castardo
Service Leader: Bro. Eder Gayondato
Scripture Reader: Bro. Abbey Chavez
Music Lead: Bro. Jherwin Gadaingan`,

  communion: `January 3, 2027
Preparatory Song: S1
Welcome and Announcement
Call to Worship and Prayer of Adoration: P-call
Congregational Singing: S2
Congregational Singing: S3

Scripture Reading: P-reading
Prayer of Confession
Congregational Singing: S4
Congregational Reading of Scripture: P-congregational
Prayer of Thanksgiving
Congregational Singing: S5

Pastoral Prayer
Congregational Singing: S6

Sermon Passage: P-sermon
Response Song: S7

Communion Proper
Communion Song: Behold The Lamb
Benediction
Moment of Silence and Reflection
Doxology

Preacher: Pastor Kim Castardo
Service Leader: Bro. Eder Gayondato
Music Leader: Bro. Jherwin Gadaingan
Scripture Reader: Bro. Abbey Chavez
Pastoral Prayer: Pastor Mark Casas
Communion Fencing: Pastor Kim Castardo`,
  cpp: `January 10, 2027
Preparatory Song: S1
Call to Worship: P-call
Congregational Singing: S2
Congregational Singing: S3

Scripture Reading: P-reading
Prayer of Confession
Congregational Singing: S4
Congregational Reading of Scripture: P-congregational
Prayer of Thanksgiving
Congregational Singing: S5

Pastoral Prayer
Congregational Singing: S6

Sermon: P-sermon
Response Song: S7

Preacher: Pastor Kim Castardo
Service Leader: Bro. Eder Gayondato
Scripture Reader: Bro. Abbey Chavez
Music Lead: Bro. Jherwin Gadaingan

Congregational Prayer and Praise
Exhortation: Deacon JP Tolin
Congregational Singing: C1
Congregational Singing: C2`,

  creed: `December 27, 2026
Preparatory Song: S1
Call to Worship: P-call
Congregational Singing: S2
Congregational Singing: S3

Scripture Reading: P-reading
Prayer of Confession
Congregational Singing: S4
Congregational Reading of Creed: Nicene Creed
Prayer of Thanksgiving
Congregational Singing: S5

Pastoral Prayer
Congregational Singing: S6

Sermon: P-sermon
Response Song: S7

Preacher: Pastor Kim Castardo
Service Leader: Bro. Eder Gayondato
Scripture Reader: Bro. Abbey Chavez
Music Lead: Bro. Jherwin Gadaingan`,
}

describe('formatLiturgy', () => {
  it('matches Template A — Regular Sunday exactly', () => {
    expect(formatLiturgy(TEMPLATES.regular, '2026-12-20', values)).toBe(EXPECTED.regular)
  })

  it('matches Template B — First Sunday (Communion) exactly', () => {
    expect(formatLiturgy(TEMPLATES.communion, '2027-01-03', values)).toBe(EXPECTED.communion)
  })

  it('matches the Second Sunday (CPP) template exactly', () => {
    expect(formatLiturgy(TEMPLATES.cpp, '2027-01-10', values)).toBe(EXPECTED.cpp)
  })

  it('matches Template C — Last Sunday (Creed) exactly', () => {
    expect(formatLiturgy(TEMPLATES.creed, '2026-12-27', values)).toBe(EXPECTED.creed)
  })

  it('never outputs values of fields hidden by the template', () => {
    const regular = formatLiturgy(TEMPLATES.regular, '2026-12-20', values)
    expect(regular).not.toContain('Nicene Creed')
    expect(regular).not.toContain('Communion')
    expect(regular).not.toContain('Pastor Mark Casas')
    expect(regular).not.toContain('Congregational Prayer and Praise')
    expect(regular).not.toContain('Deacon JP Tolin')
    expect(regular).not.toContain('C1')

    const communion = formatLiturgy(TEMPLATES.communion, '2027-01-03', values)
    expect(communion).not.toContain('Creed')

    const creed = formatLiturgy(TEMPLATES.creed, '2026-12-27', values)
    expect(creed).not.toContain('Congregational Reading of Scripture')
    expect(creed).not.toContain('P-congregational')
  })

  it('leaves labels bare for empty values, with no placeholders, braces or markup', () => {
    const text = formatLiturgy(TEMPLATES.regular, '2026-12-20', {})
    expect(text).not.toMatch(/[{}()<>*#]|undefined|null/)
    expect(text.split('\n')[1]).toBe('Preparatory Song:')
    expect(text).not.toMatch(/ \n| $/) // no trailing spaces
    expect(text).toContain('Prayer of Confession\nCongregational Singing:')
  })

  it('trims whitespace around typed values', () => {
    const text = formatLiturgy(TEMPLATES.regular, '2026-12-20', { song1: '  Amazing Grace  ' })
    expect(text.split('\n')[1]).toBe('Preparatory Song: Amazing Grace')
  })

  it('uses plain \\n line breaks and single blank lines between paragraphs', () => {
    const text = formatLiturgy(TEMPLATES.communion, '2027-01-03', values)
    expect(text).not.toContain('\r')
    expect(text).not.toMatch(/\n{3,}/)
    expect(text.split('\n\n')).toHaveLength(6)
  })
})

describe('guest preacher', () => {
  const guest = { ...values, preacher: 'Guest Preacher (Custom)', guestPreacher: '  Rev. Juan Dela Cruz ' }
  it('prints the guest name, never the placeholder option', () => {
    const text = formatLiturgy(TEMPLATES.regular, '2026-12-20', guest)
    expect(text).toContain('\nPreacher: Rev. Juan Dela Cruz\nService Leader:')
    expect(text).not.toContain('Guest Preacher (Custom)')
  })
  it('counts as empty until the guest is named', () => {
    const named = completion(TEMPLATES.regular, guest)
    const unnamed = completion(TEMPLATES.regular, { ...guest, guestPreacher: ' ' })
    expect(unnamed.filled).toBe(named.filled - 1)
    expect(formatLiturgy(TEMPLATES.regular, '2026-12-20', { ...guest, guestPreacher: '' })).toContain('\nPreacher:\n')
  })
})

describe('completion', () => {
  it('counts only applicable editable fields', () => {
    // Preacher counts as a required field (poster), though it is not in the copied text.
    expect(completion(TEMPLATES.regular, {})).toEqual({ filled: 0, total: 15 })
    expect(completion(TEMPLATES.communion, {})).toEqual({ filled: 0, total: 17 })
    expect(completion(TEMPLATES.creed, {})).toEqual({ filled: 0, total: 15 })
    expect(completion(TEMPLATES.cpp, {})).toEqual({ filled: 0, total: 18 })
    expect(completion(TEMPLATES.cpp, values)).toEqual({ filled: 18, total: 18 })
    expect(completion(TEMPLATES.regular, values)).toEqual({ filled: 15, total: 15 })
    expect(completion(TEMPLATES.regular, { song1: '   ' })).toEqual({ filled: 0, total: 15 })
  })

  it('every template field resolves to a definition', () => {
    for (const t of Object.values(TEMPLATES)) expect(templateFields(t).length).toBeGreaterThan(0)
  })
})

describe('lists of values', () => {
  it('keep the exact names and order', () => {
    expect(LISTS.serviceLeader).toEqual([
      'Bro. Eder Gayondato',
      'Deacon John Paul Tolin',
      'Deacon Angelo Kabigting',
      'Pastor Roseman Natunay',
      'Pastor Mark Casas',
    ])
    expect(LISTS.scriptureReader).toEqual([
      'Bro. Jervil Angelo De Leon',
      'Bro. Joshua Valientes',
      'Bro. Abbey Chavez',
      'Bro. Elbert Lloveras',
    ])
    expect(LISTS.musicLead).toEqual(['Bro. Jherwin Gadaingan', 'Bro. Joshua Valientes', 'Bro. Eder Gayondato'])
    const pastors = ['Pastor Roseman Natunay', 'Pastor Mark Casas', 'Pastor Kim Castardo']
    expect(LISTS.pastoralPrayer).toEqual(pastors)
    expect(LISTS.communionFencing).toEqual(pastors)
    expect(LISTS.creed).toEqual(['Nicene Creed', 'Apostles Creed'])
    expect(LISTS.preacher).toEqual(['Pastor Kim Castardo', 'Pastor Mark Casas', 'Pastor Roseman Natunay', 'Guest Preacher (Custom)'])
    expect(LISTS.exhortation).toEqual([
      'Bro. Jherwin Gadaingan',
      'Bro. Joshua Valientes',
      'Bro. Abbey Valientes',
      'Deacon Angelo Kabigting',
      'Bro. Jervil Angelo De Leon',
      'Deacon JP Tolin',
    ])
  })
})

describe('Communion Sunday and punctuation', () => {
  it('never puts a colon after Prayer of Confession, in any template, with or without a song', () => {
    for (const t of Object.values(TEMPLATES))
      for (const v of [values, {}, { song4: 'Old Rugged Cross' }]) {
        const text = formatLiturgy(t, '2027-01-03', v)
        expect(text).toMatch(/\nPrayer of Confession\n/)
        expect(text).not.toContain('Prayer of Confession:')
      }
  })

  it('keeps the colons that carry values', () => {
    const text = formatLiturgy(TEMPLATES.communion, '2027-01-03', { ...values, callToWorship: 'Psalm 150:1', sermon: 'Nehemiah 11:1-36' })
    expect(text).toContain('Call to Worship and Prayer of Adoration: Psalm 150:1')
    expect(text).toContain('Sermon Passage: Nehemiah 11:1-36')
    expect(text).toContain('Preparatory Song: S1')
    expect(text).toContain('Scripture Reader: Bro. Abbey Chavez')
  })

  it('has Scripture Reading after the first two songs and before Prayer of Confession, apart from the congregational reading', () => {
    const lines = formatLiturgy(TEMPLATES.communion, '2027-01-03', values).split('\n')
    const at = (s: string) => lines.findIndex((l) => l.startsWith(s))
    expect(at('Scripture Reading: P-reading')).toBe(at('Congregational Singing: S3') + 2)
    expect(at('Scripture Reading:')).toBeLessThan(at('Prayer of Confession'))
    expect(at('Congregational Reading of Scripture: P-congregational')).toBe(at('Congregational Singing: S4') + 1)
    expect(at('Communion Proper')).toBe(at('Response Song:') + 2)
    expect(at('Benediction')).toBeGreaterThan(at('Communion Song:'))
    expect(templateFields(TEMPLATES.communion).filter((f) => f === 'scriptureReading' || f === 'congregationalReading')).toEqual(['scriptureReading', 'congregationalReading'])
  })

  it('counts Scripture Reading on its own for completion', () => {
    const full = completion(TEMPLATES.communion, values)
    expect(full).toEqual({ filled: 17, total: 17 })
    expect(completion(TEMPLATES.communion, { ...values, scriptureReading: '' }).filled).toBe(16)
  })

  it('never prints the form’s song descriptions', () => {
    for (const t of Object.values(TEMPLATES)) expect(formatLiturgy(t, '2027-01-03', values)).not.toMatch(/Confession Song|Thanksgiving Song|Anticipatory Song/)
  })
})