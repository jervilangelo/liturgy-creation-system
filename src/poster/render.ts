import './fonts.css'
import { POSTER, posterFont } from './config'
import type { PosterContent } from './content'
import { layoutPoster, type Measure, type PosterLayout } from './layout'

export interface PosterAssets {
  background: HTMLImageElement
  logo: HTMLImageElement
  measure: Measure
}

const asset = (path: string) => `${import.meta.env.BASE_URL}${path}`

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(`Could not load ${src}`))
    img.src = src
  })
}

let assetsPromise: Promise<PosterAssets> | null = null

/** Loads Lora (both weights), the background and the logo once; every render waits for them. */
export function loadPosterAssets(): Promise<PosterAssets> {
  assetsPromise ??= (async () => {
    const [background, logo] = await Promise.all([
      loadImage(asset(POSTER.background)),
      loadImage(asset(POSTER.logo.src)),
      document.fonts.load(posterFont(400, 72), 'ORDER OF WORSHIP Ññ'),
      document.fonts.load(posterFont(700, 72), 'December 20 2026'),
    ])
    if (!document.fonts.check(posterFont(400, 72)) || !document.fonts.check(posterFont(700, 72))) {
      throw new Error('The Lora font did not load.')
    }
    const ctx = document.createElement('canvas').getContext('2d')!
    const measure: Measure = (text, font) => {
      ctx.font = font
      return ctx.measureText(text).width
    }
    return { background, logo, measure }
  })().catch((e) => {
    assetsPromise = null
    throw e
  })
  return assetsPromise
}

export const posterLayout = (content: PosterContent, assets: PosterAssets) => layoutPoster(content, assets.measure)

/** Draws the poster in poster pixels (0–3000). The caller scales the context for previews. */
export function drawPoster(ctx: CanvasRenderingContext2D, layout: PosterLayout, assets: PosterAssets) {
  const S = POSTER.size
  ctx.save()
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(assets.background, 0, 0, S, S)

  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = POSTER.colors.heading
  ctx.font = layout.heading.font
  ctx.textAlign = 'center'
  ctx.fillText(layout.heading.text, layout.heading.x, layout.heading.baseline)

  const d = POSTER.divider
  ctx.strokeStyle = POSTER.colors.divider
  ctx.lineWidth = d.thickness
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(d.x0, d.y)
  ctx.lineTo(d.x1, d.y)
  ctx.stroke()

  ctx.textAlign = 'left'
  ctx.fillStyle = POSTER.colors.date
  ctx.font = layout.date.font
  ctx.fillText(layout.date.text, layout.date.x, layout.date.baseline)

  ctx.fillStyle = POSTER.colors.body
  ctx.font = layout.body.font
  for (const run of layout.body.runs) {
    if (run.bullet) {
      ctx.beginPath()
      ctx.arc(run.bullet.cx, run.bullet.cy, run.bullet.r, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.fillText(run.text, run.x, run.baseline)
  }

  const L = POSTER.logo
  ctx.drawImage(assets.logo, L.x, L.y, L.width, (L.width * assets.logo.naturalHeight) / assets.logo.naturalWidth)
  ctx.restore()
}

/** The full-resolution PNG, drawn with exactly the layout the preview shows. */
export async function exportPoster(layout: PosterLayout, assets: PosterAssets): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = POSTER.size
  canvas.height = POSTER.size
  drawPoster(canvas.getContext('2d')!, layout, assets)
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not create the PNG.'))), 'image/png'),
  )
}

export const posterFileName = (date: string) => `ECCM-Order-of-Worship-${date}.png`
