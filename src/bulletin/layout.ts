import type { FontFamily, Para, Run, TextElement } from './model'

/**
 * One text layout for the editor, previews and PDF: line breaks, alignment, columns and
 * fitting are decided here once, from the real font metrics, so the screen and the printed
 * page break lines in the same places.
 */

/** The first baseline sits this far below the box top, as a multiple of the font size. */
export const BASELINE = 0.93

export interface Variant {
  font: FontFamily
  bold: boolean
  italic: boolean
}
/** Width in points of `text` in the variant at `size`, without letter spacing. */
export type Measure = (text: string, variant: Variant, size: number) => number

export interface Segment extends Variant {
  text: string
  /** Offset from the column's left edge. */
  x: number
  width: number
  size: number
  color: string
  underline: boolean
  sup: boolean
}
export interface Line {
  /** Baseline, from the element's top. */
  y: number
  /** Column's left offset from the element's left. */
  colX: number
  segments: Segment[]
}
export interface Layout {
  lines: Line[]
  /** Height the content needs in its last column. */
  height: number
  overflow: boolean
  /** Font size multiplier applied by Auto Fit (1 when unchanged). */
  scale: number
}

/** Rough metrics for tests and for the moment before fonts load. */
export const approximate: Measure = (text, v, size) => text.length * size * (v.bold ? 0.53 : 0.5)

interface Token {
  text: string
  run: Run
  space: boolean
}

function tokens(p: Para): Token[] {
  const out: Token[] = []
  for (const run of p.runs)
    for (const part of run.text.split(/( +)/)) if (part) out.push({ text: part, run, space: /^ +$/.test(part) })
  return out
}

export function layoutText(el: TextElement, measure: Measure, scale = 1): Layout {
  const s = el.style
  const cols = Math.max(1, Math.round(s.columns || 1))
  const colW = (el.w - (s.columnGap || 0) * (cols - 1)) / cols
  const lines: Line[] = []
  let col = 0
  let cursor = 0
  let overflow = false
  const sizeOf = (r: Run) => (r.size ?? s.size) * scale * (r.sup ? 0.6 : 1)
  const variant = (r: Run): Variant => ({ font: s.font, bold: !!(r.bold ?? s.bold), italic: !!(r.italic ?? s.italic) })
  const width = (t: Token) => measure(t.text, variant(t.run), sizeOf(t.run)) + (s.letterSpacing || 0) * t.text.length

  const place = (lineSize: number) => {
    const advance = lineSize * s.lineHeight
    if (cursor > 0 && cursor + advance > el.h + 0.5) {
      if (col < cols - 1) {
        col++
        cursor = 0
      } else overflow = true
    }
    const y = cursor + BASELINE * lineSize
    cursor += advance
    return y
  }

  for (const para of el.paragraphs) {
    const align = para.align ?? s.align
    const toks = tokens(para)
    if (!toks.length || toks.every((t) => t.space)) {
      place(s.size * scale)
      cursor += s.paraSpacing || 0
      continue
    }
    // Greedy wrap within the column width.
    const rows: Token[][] = [[]]
    let used = 0
    for (const t of toks) {
      const w = width(t)
      const row = rows.at(-1)!
      if (!t.space && row.length && used + w > colW + 0.01) {
        while (row.length && row.at(-1)!.space) row.pop()
        rows.push([t])
        used = w
      } else if (!(t.space && !row.length)) {
        row.push(t)
        used += w
      }
    }
    rows.forEach((row, i) => {
      while (row.length && row.at(-1)!.space) row.pop()
      const lineSize = Math.max(...row.filter((t) => !t.run.sup).map((t) => sizeOf(t.run)), s.size * scale * 0.6)
      const y = place(lineSize)
      const widths = row.map(width)
      const total = widths.reduce((a, b) => a + b, 0)
      const last = i === rows.length - 1
      const spaces = row.filter((t) => t.space).length
      const extra = align === 'justify' && !last && spaces ? (colW - total) / spaces : 0
      let x = align === 'center' ? (colW - total) / 2 : align === 'right' ? colW - total : 0
      const segments: Segment[] = []
      row.forEach((t, k) => {
        const w = widths[k] + (t.space ? extra : 0)
        if (!t.space || t.run.underline)
          segments.push({
            ...variant(t.run),
            text: t.text,
            x,
            width: widths[k],
            size: sizeOf(t.run),
            color: t.run.color ?? s.color,
            underline: !!t.run.underline,
            sup: !!t.run.sup,
          })
        x += w
      })
      lines.push({ y, colX: col * (colW + (s.columnGap || 0)), segments })
    })
    cursor += s.paraSpacing || 0
  }
  return { lines, height: cursor, overflow: overflow || cursor > el.h + 0.5, scale }
}

/** Auto Fit: the largest scale (down to the minimum size) at which the text fits its box. */
export function fitText(el: TextElement, measure: Measure): Layout {
  const full = layoutText(el, measure)
  if (el.style.fit !== 'auto' || !full.overflow) return full
  let lo = Math.min(1, el.style.minSize / el.style.size)
  let hi = 1
  const floor = layoutText(el, measure, lo)
  if (floor.overflow) return floor
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) / 2
    if (layoutText(el, measure, mid).overflow) hi = mid
    else lo = mid
  }
  return layoutText(el, measure, lo)
}
