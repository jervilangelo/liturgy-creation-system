import { describe, expect, it } from 'vitest'
import { knownHeading } from './momHeadings'
import { addSection, mergeWithPrevious, movePoint, parseMOM, promotePoint, removePoint, renameSection } from './parseMOM'

const titles = (raw: string) => parseMOM(raw).sections.map((s) => s.title)
const shape = (raw: string) => parseMOM(raw).sections.map((s) => [s.title, s.points])

describe('MOM section headings', () => {
  it('starts a new section at each known heading, even without blank lines (the reported issue)', () => {
    const raw = 'Service Leading\nFeedback point 1.\nFeedback point 2.\nPrayer of Thanksgiving\nFeedback point 3.\nFeedback point 4.\nSermon\nFeedback point 5.\nFeedback point 6.'
    expect(shape(raw)).toEqual([
      ['Service Leading', ['Feedback point 1.', 'Feedback point 2.']],
      ['Prayer of Thanksgiving', ['Feedback point 3.', 'Feedback point 4.']],
      ['Sermon', ['Feedback point 5.', 'Feedback point 6.']],
    ])
  })

  it('organizes the example minutes into independent sections, keeping every point and the written order', () => {
    const raw = `Prayer of Confession
The prayer was clear and encouraging.
The transition to the confession song was smooth.
The prayer appropriately addressed the congregation.

Prayer of Thanksgiving
Appreciated the intentional pause before beginning the prayer.
Commended the inclusion of specific personal requests.
Integrated the Scripture text into the prayer.

Foundations Class
The discussion was engaging.
Participants actively contributed to the discussion.

Other Matters
Review the upcoming ministry assignments.`
    const m = parseMOM(raw)
    expect(m.sections.map((s) => [s.title, s.points.length])).toEqual([['Prayer of Confession', 3], ['Prayer of Thanksgiving', 3], ['Foundations Class', 2], ['Other Matters', 1]])
    const every = raw.split('\n').filter((l) => l && !m.sections.some((s) => s.title === l))
    expect(m.sections.flatMap((s) => s.points)).toEqual(every)
  })

  it.each([
    'Prayer of Thanksgiving', 'Prayer of Thanksgiving:', 'PRAYER OF THANKSGIVING', '**Prayer of Thanksgiving**', '**Prayer of Thanksgiving:**',
    '# Prayer of Thanksgiving', '## Prayer of Thanksgiving', '- Prayer of Thanksgiving', '• Prayer of Thanksgiving', '3. Prayer of Thanksgiving',
    'III. PRAYER OF THANKSGIVING:', '  prayer of thanksgiving  ', 'Thanksgiving Prayer', 'Prayer of Thanksgiving —',
  ])('recognizes %s as Prayer of Thanksgiving', (line) => {
    expect(titles(`Service Leading\nGood.\n${line}\nThe pause helped.`)).toEqual(['Service Leading', 'Prayer of Thanksgiving'])
  })

  it.each([['Confession Prayer', 'Prayer of Confession'], ['Sermon Review', 'Sermon'], ['Foundation Class', 'Foundations Class'], ['Other Concerns', 'Other Matters'], ['Audio & Visual', 'Audio and Visual'], ['Music Ministry Feedback', 'Music Ministry']])(
    'maps the alias %s to %s', (alias, canonical) => expect(knownHeading(alias)).toBe(canonical),
  )

  it('keeps a sentence that mentions a heading as feedback', () => {
    expect(shape('Service Leading\nThe team appreciated how the Prayer of Thanksgiving incorporated the Scripture passage.\nPrayer of Thanksgiving.'))
      .toEqual([['Service Leading', ['The team appreciated how the Prayer of Thanksgiving incorporated the Scripture passage.', 'Prayer of Thanksgiving.']]])
  })

  it('keeps Scripture Reading apart from Congregational Reading of Scripture, and Sermon apart from Preaching', () => {
    expect(titles('Scripture Reading\nClear.\nCongregational Reading of Scripture\nTogether.\nSermon\nGood.\nPreaching\nFine.'))
      .toEqual(['Scripture Reading', 'Congregational Reading of Scripture', 'Sermon', 'Preaching'])
  })

  it('still recognizes custom headings with reliable formatting, and keeps unrecognized text', () => {
    const m = parseMOM('Thanks everyone.\n\nSpecial Events\nA long thought\ncontinues here.\n**Youth Camp**\nPlan it.\nNot a heading line\nstill a point.')
    expect(m.lead).toBe('Thanks everyone.')
    expect(m.sections.map((s) => [s.title, s.points])).toEqual([
      ['Special Events', ['A long thought\ncontinues here.']],
      ['Youth Camp', ['Plan it.', 'Not a heading line\nstill a point.']],
    ])
  })

  it('keeps nested points, numbered lists and multiline points, with Windows line endings', () => {
    const m = parseMOM('Music Ministry\r\n- Tempo was good.\r\n  - Slightly fast on song 3.\r\n- Volume.\r\n1. First.\r\n2. Second.\r\n\r\nA paragraph that wraps\r\nonto a second line.')
    expect(m.sections[0].points).toEqual(['Tempo was good.\n  - Slightly fast on song 3.', 'Volume.', '1. First.', '2. Second.', 'A paragraph that wraps\nonto a second line.'])
  })

  it('keeps repeated headings as written and counts only points', () => {
    const m = parseMOM('Sermon\nA.\nMusic\nB.\nSermon\nC.\nAction Items')
    expect(m.sections.map((s) => [s.title, s.points.length])).toEqual([['Sermon', 1], ['Music', 1], ['Sermon', 1], ['Action Items', 0]])
  })
})

describe('MOM corrections', () => {
  const raw = 'Service Leading\nGood start.\nPrayer for the sick was moving.\nSermon\nClear outline.'
  const m = parseMOM(raw)

  it('promotes a point to a new section with the points after it', () => {
    const next = promotePoint(raw, m, 0, 1)
    expect(shape(next)).toEqual([['Service Leading', ['Good start.']], ['Prayer for the sick was moving.', []], ['Sermon', ['Clear outline.']]])
  })
  it('renames a section, and the custom name survives the next parse', () => {
    expect(titles(renameSection(raw, m, 0, 'Leading and Welcome'))).toEqual(['Leading and Welcome', 'Sermon'])
    expect(titles(renameSection(raw, m, 1, 'preaching'))).toEqual(['Service Leading', 'Preaching'])
  })
  it('merges a section into the one above it', () => {
    expect(shape(mergeWithPrevious(raw, m, 1))).toEqual([['Service Leading', ['Good start.', 'Prayer for the sick was moving.', 'Clear outline.']]])
  })
  it('moves and removes points without losing others', () => {
    expect(shape(movePoint(raw, m, 0, 0, 1))).toEqual([['Service Leading', ['Prayer for the sick was moving.']], ['Sermon', ['Clear outline.', 'Good start.']]])
    expect(shape(movePoint(raw, m, 1, 0, 0))).toEqual([['Service Leading', ['Good start.', 'Prayer for the sick was moving.', 'Clear outline.']], ['Sermon', []]])
    expect(shape(removePoint(raw, m, 0, 0))).toEqual([['Service Leading', ['Prayer for the sick was moving.']], ['Sermon', ['Clear outline.']]])
  })
  it('adds a section that reads back as its own heading', () => {
    expect(titles(addSection(raw, 'Upcoming Events'))).toEqual(['Service Leading', 'Sermon', 'Upcoming Events'])
    expect(titles(addSection(raw, 'Youth Night'))).toEqual(['Service Leading', 'Sermon', 'Youth Night'])
  })
  it('keeps Windows line endings when editing', () => {
    expect(renameSection('Sermon\r\nA.', parseMOM('Sermon\r\nA.'), 0, 'Preaching')).toBe('Preaching\r\nA.')
  })
})
