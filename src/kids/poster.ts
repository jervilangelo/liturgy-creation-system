import '../poster/fonts.css'

/**
 * Kids Ministry Schedule poster: 3000 × 3000 px, square for Messenger. Every coordinate is in
 * poster pixels; the preview scales the same drawing. Independent of the app's theme.
 */
export const SIZE = 3000
const FONT = 'Lora'
const INK = '#2a251f'
const MUTED = '#6f6557'
const GOLD = '#b8892c'
const PAPER = '#f7f1e4'

export interface PosterContent {
  kind: 'class' | 'cancelled'
  date: string
  teacher: string
  assistant: string
  food: string
  lesson: string
  title: string
  reason: string
  /** 0.85–1.15: the person's text size adjustment. */
  scale: number
}

let assets: Promise<HTMLImageElement> | null = null
/** Lora (both weights) and the logo, loaded once; drawing waits for them. */
export function loadPosterAssets(): Promise<HTMLImageElement> {
  assets ??= (async () => {
    const logo = new Image()
    logo.decoding = 'async'
    const loaded = new Promise<void>((resolve, reject) => {
      logo.onload = () => resolve()
      logo.onerror = () => reject(new Error('The ECC Manila logo did not load.'))
    })
    logo.src = `${import.meta.env.BASE_URL}img/logo.png`
    await Promise.all([loaded, document.fonts.load(`400 80px ${FONT}`, 'Kids Ñ ñ'), document.fonts.load(`700 80px ${FONT}`, 'Kids Ñ ñ')])
    if (!document.fonts.check(`700 80px ${FONT}`)) throw new Error('The poster font did not load.')
    return logo
  })().catch((e) => {
    assets = null
    throw e
  })
  return assets
}

const font = (weight: number, size: number) => `${weight} ${size}px ${FONT}`

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const words = text.split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let line = ''
  for (const word of words) {
    const next = line ? line + ' ' + word : word
    if (ctx.measureText(next).width <= width || !line) line = next
    else {
      lines.push(line)
      line = word
    }
  }
  if (line) lines.push(line)
  // A single word wider than the line is split by characters rather than cut.
  return lines.flatMap((l) => {
    if (ctx.measureText(l).width <= width) return [l]
    const parts: string[] = []
    let part = ''
    for (const ch of l) {
      if (ctx.measureText(part + ch).width > width && part) {
        parts.push(part)
        part = ch
      } else part += ch
    }
    return part ? [...parts, part] : parts
  })
}

/** Largest size from `max` down to `min` at which the text fits in `maxLines`; never truncates. */
function fit(ctx: CanvasRenderingContext2D, text: string, weight: number, max: number, min: number, width: number, maxLines: number) {
  for (let size = max; size >= min; size -= 2) {
    ctx.font = font(weight, size)
    const lines = wrap(ctx, text, width)
    if (lines.length <= maxLines) return { size, lines }
  }
  ctx.font = font(weight, min)
  return { size: min, lines: wrap(ctx, text, width) }
}

interface Block {
  height: number
  draw: (y: number) => void
}

export function drawPoster(ctx: CanvasRenderingContext2D, c: PosterContent, logo: HTMLImageElement) {
  const S = SIZE
  const k = Math.min(1.15, Math.max(0.85, c.scale || 1))
  const cx = S / 2
  const width = 2280
  ctx.save()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = PAPER
  ctx.fillRect(0, 0, S, S)
  // A soft warm light from the top, and a fine gold frame.
  const glow = ctx.createRadialGradient(cx, 600, 200, cx, 900, 2300)
  glow.addColorStop(0, 'rgba(255,255,255,0.55)')
  glow.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, S, S)
  ctx.strokeStyle = 'rgba(184,137,44,0.55)'
  ctx.lineWidth = 6
  ctx.strokeRect(150, 150, S - 300, S - 300)

  // Logo (990 × 830, transparent margins).
  const logoW = 470
  const logoH = (logoW * 830) / 990
  ctx.drawImage(logo, cx - logoW / 2, 250, logoW, logoH)

  const blocks: Block[] = []
  const gap = (h: number): Block => ({ height: h, draw: () => {} })
  const line = (text: string, weight: number, size: number, color: string, tracking = 0): Block => ({
    height: size * 1.25,
    draw: (y) => {
      ctx.font = font(weight, size)
      ctx.fillStyle = color
      ctx.letterSpacing = tracking ? `${tracking}px` : '0px'
      ctx.fillText(text, cx, y + size)
      ctx.letterSpacing = '0px'
    },
  })
  const rule = (w: number): Block => ({
    height: 6,
    draw: (y) => {
      ctx.fillStyle = GOLD
      ctx.fillRect(cx - w / 2, y, w, 6)
    },
  })
  const wrapped = (text: string, weight: number, max: number, min: number, maxLines: number, color: string): Block => {
    const f = fit(ctx, text, weight, Math.round(max * k), Math.round(min * k), width, maxLines)
    const lh = f.size * 1.3
    return {
      height: f.lines.length * lh,
      draw: (y) => {
        ctx.font = font(weight, f.size)
        ctx.fillStyle = color
        f.lines.forEach((l, i) => ctx.fillText(l, cx, y + f.size + i * lh))
      },
    }
  }
  const field = (label: string, value: string): Block[] => [
    line(label.toUpperCase(), 700, Math.round(46 * k), GOLD, 10),
    gap(8),
    wrapped(value || '—', 400, 92, 60, 2, INK),
  ]

  blocks.push(line('KIDS MINISTRY SCHEDULE', 700, Math.round(54 * k), GOLD, 14), gap(34))
  if (c.kind === 'cancelled') {
    blocks.push(wrapped(`Kids Sunday School — ${c.date}`, 700, 104, 70, 2, INK), gap(90), rule(220), gap(110))
    blocks.push(line('NO CLASS', 700, Math.round(230 * k), INK, 6), gap(70))
    if (c.reason.trim()) blocks.push(wrapped(c.reason, 400, 100, 60, 3, MUTED))
  } else {
    blocks.push(wrapped(`Kids Sunday School — ${c.date}`, 700, 104, 70, 2, INK), gap(80), rule(220), gap(90))
    blocks.push(...field('Teacher', c.teacher), gap(64), ...field('Assistant', c.assistant), gap(64), ...field('Food', c.food), gap(84), rule(120), gap(84))
    blocks.push(line(c.lesson ? `LESSON ${c.lesson}`.toUpperCase() : 'LESSON', 700, Math.round(52 * k), GOLD, 12), gap(26))
    blocks.push(wrapped(c.title || '—', 700, 112, 58, 6, INK))
  }

  // Centre the stack between the logo and the bottom margin; if it is taller, start at the top.
  const top = 250 + logoH + 70
  const bottom = S - 260
  const total = blocks.reduce((a, b) => a + b.height, 0)
  let y = total < bottom - top ? top + (bottom - top - total) / 2 : top
  for (const b of blocks) {
    b.draw(y)
    y += b.height
  }
  ctx.restore()
  return { overflow: y > S - 170 }
}

export async function posterBlob(c: PosterContent): Promise<Blob> {
  const logo = await loadPosterAssets()
  const canvas = document.createElement('canvas')
  canvas.width = SIZE
  canvas.height = SIZE
  drawPoster(canvas.getContext('2d')!, c, logo)
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('The poster could not be exported.'))), 'image/png'))
}
