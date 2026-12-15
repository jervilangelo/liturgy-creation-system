import { POSTER, posterFont } from './config'
import type { PosterContent } from './content'

/** Width of `text` in poster pixels for a CSS font string. Injected so layout is testable. */
export type Measure = (text: string, font: string) => number

export interface TextRun {
  text: string
  x: number
  baseline: number
  /** A bullet dot drawn before this run (first line of a song). */
  bullet?: { cx: number; cy: number; r: number }
}

export interface PosterLayout {
  heading: { text: string; font: string; size: number; x: number; baseline: number }
  date: { text: string; font: string; x: number; baseline: number }
  body: { font: string; size: number; lineHeight: number; runs: TextRun[] }
  /** False when the text had to shrink below the readable size to fit. */
  readable: boolean
  /** True when even the smallest size could not keep text inside the safe area. */
  overflow: boolean
}

const B = POSTER.body

/** Greedy word wrap; a single word wider than the line is split by characters, never dropped. */
function wrap(text: string, firstWidth: number, nextWidth: number, measure: Measure, font: string): string[] {
  const words = text.split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let current = ''
  const limit = () => (lines.length === 0 ? firstWidth : nextWidth)
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word
    if (measure(candidate, font) <= limit()) {
      current = candidate
      continue
    }
    if (current) lines.push(current)
    current = word
    while (measure(current, font) > limit() && current.length > 1) {
      let cut = current.length - 1
      while (cut > 1 && measure(current.slice(0, cut), font) > limit()) cut--
      lines.push(current.slice(0, cut))
      current = current.slice(cut)
    }
  }
  if (current || lines.length === 0) lines.push(current)
  return lines
}

/** Right edge available to a line whose baseline is at `baseline` (keeps clear of the logo). */
function rightLimit(baseline: number, size: number) {
  return baseline + size * 0.3 > POSTER.logo.top ? POSTER.logo.clearX : B.right
}

function layoutBody(content: PosterContent, size: number, measure: Measure) {
  const font = posterFont(B.weight, size)
  const lineHeight = B.lineHeight * (size / B.size)
  const scale = size / B.size
  const bulletTextX = B.left + (B.bulletTextX - B.left) * scale
  const runs: TextRun[] = []
  let baseline = B.firstBaseline
  let fits = true

  for (const item of content.items) {
    if (item.kind === 'gap') {
      baseline += lineHeight
      continue
    }
    const x = item.kind === 'bullet' ? bulletTextX : B.left
    const nextX = item.kind === 'bullet' ? bulletTextX : B.left + size * B.hangingIndent
    // Wrap line by line so each line knows whether it sits beside the logo.
    const words = item.text
    let remaining = words
    let first = true
    while (remaining) {
      const startX = first ? x : nextX
      const [head, ...rest] = wrap(remaining, rightLimit(baseline, size) - startX, rightLimit(baseline, size) - nextX, measure, font)
      runs.push({
        text: head,
        x: startX,
        baseline,
        bullet:
          first && item.kind === 'bullet'
            ? { cx: B.left + (B.bulletCenterX - B.left) * scale, cy: baseline - size * 0.33, r: B.bulletRadius * scale }
            : undefined,
      })
      if (baseline + size * 0.28 > B.bottom) fits = false
      baseline += lineHeight
      remaining = rest.join(' ')
      first = false
    }
  }
  return { font, size, lineHeight, runs, fits }
}

/** Positions every element. The body shrinks step by step until it fits the safe area. */
export function layoutPoster(content: PosterContent, measure: Measure): PosterLayout {
  const H = POSTER.heading
  const headingFontAt100 = posterFont(H.weight, 100)
  const headingSize = (H.width / measure(H.text, headingFontAt100)) * 100
  const headingFont = posterFont(H.weight, headingSize)

  let body = layoutBody(content, B.size, measure)
  for (let size = B.size - 0.5; !body.fits && size >= B.minSize; size -= 0.5) {
    body = layoutBody(content, size, measure)
  }

  const D = POSTER.date
  const dateFont = posterFont(D.weight, D.size)
  return {
    heading: { text: H.text, font: headingFont, size: headingSize, x: H.centerX, baseline: H.baseline },
    date: { text: content.date, font: dateFont, x: D.right - measure(content.date, dateFont), baseline: D.baseline },
    body: { font: body.font, size: body.size, lineHeight: body.lineHeight, runs: body.runs },
    readable: body.fits && body.size >= B.readableSize,
    overflow: !body.fits,
  }
}
