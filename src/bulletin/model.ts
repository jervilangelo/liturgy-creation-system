/**
 * The bulletin document: logical pages in reading order, each holding positioned elements.
 * Coordinates are PDF points from the top-left of a page, independent of screen and zoom.
 * The editor, the three views and the PDF export all read this one model.
 */

export const FONTS = ['charis', 'arimo'] as const
export type FontFamily = (typeof FONTS)[number]
export const FONT_LABEL: Record<FontFamily, string> = { charis: 'Charis SIL', arimo: 'Arimo' }

export interface Run {
  text: string
  bold?: boolean
  italic?: boolean
  underline?: boolean
  /** Superscript, e.g. a verse number. */
  sup?: boolean
  /** Overrides the element's font size (points). */
  size?: number
  color?: string
}
export interface Para {
  runs: Run[]
  align?: Align
}
export type Align = 'left' | 'center' | 'right' | 'justify'
export type Fit = 'manual' | 'auto' | 'expand'

export interface TextStyle {
  font: FontFamily
  size: number
  color: string
  align: Align
  /** Multiple of the font size between baselines. */
  lineHeight: number
  /** Points added after each paragraph. */
  paraSpacing: number
  letterSpacing: number
  columns: number
  columnGap: number
  fit: Fit
  /** Auto Fit never goes below this size without the user choosing to. */
  minSize: number
  bold?: boolean
  italic?: boolean
  opacity?: number
}

/** A value taken from Liturgy Planning: remembered so edits and updates can be told apart. */
export interface Binding {
  /** Stable source key, e.g. 'song1', 'serviceDate', 'lyrics:song1', 'pageref:song1'. */
  key: string
  /** The value as it was imported. */
  source: string
  /** True once the user has edited the bound text. */
  overridden?: boolean
}

interface Base {
  id: string
  x: number
  y: number
  w: number
  h: number
  rotation?: number
  locked?: boolean
  /** Recurring template content (back cover, mission line…), locked by default. */
  recurring?: boolean
  name?: string
}
export interface TextElement extends Base {
  type: 'text'
  paragraphs: Para[]
  style: TextStyle
  /** The template's style, for Reset Formatting. */
  base?: TextStyle
  bind?: Binding
}
export interface ImageElement extends Base {
  type: 'image'
  /** An asset key (logo, QR) or a data URL the user added. */
  src: string
  opacity?: number
}
export interface LineElement extends Base {
  type: 'line'
  stroke: string
  width: number
}
export interface RectElement extends Base {
  type: 'rect'
  fill: string
  stroke?: string
  strokeWidth?: number
  radius?: number
}
/** Ruled writing lines for a notes page. */
export interface RulesElement extends Base {
  type: 'rules'
  spacing: number
  stroke: string
  width: number
}
export type Element = TextElement | ImageElement | LineElement | RectElement | RulesElement

export type PageRole = 'front' | 'back' | 'interior' | 'insert'
export interface Page {
  id: string
  role: PageRole
  /** What the page carries, so page references can find it wherever it moves. */
  content?: string
  name: string
  elements: Element[]
  /** Interior pages show their number in the footer. */
  numbered?: boolean
}

export type Imposition = 'booklet' | 'two-up'
export interface BulletinDoc {
  templateId: TemplateId
  templateVersion: number
  serviceDate: string
  /** One booklet panel or insert half, in points. */
  pageSize: { w: number; h: number }
  imposition: Imposition
  pages: Page[]
}
export type TemplateId = 'ordinary' | 'cpp' | 'communion'

let counter = 0
export const uid = (prefix = 'e') => `${prefix}${Date.now().toString(36)}${(counter++).toString(36)}`

export const plain = (text: string, run: Omit<Run, 'text'> = {}): Para[] =>
  text.split('\n').map((line) => ({ runs: [{ text: line, ...run }] }))
export const textOf = (e: TextElement) => e.paragraphs.map((p) => p.runs.map((r) => r.text).join('')).join('\n')

/** The ASCII-safe page number shown in a page's footer, counting interior pages only. */
export function pageNumbers(doc: BulletinDoc): Map<string, number> {
  const out = new Map<string, number>()
  let n = 0
  for (const p of doc.pages) if (p.role === 'interior') out.set(p.id, ++n)
  return out
}
