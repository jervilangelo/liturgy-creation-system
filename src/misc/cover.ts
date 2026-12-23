import { applyChanges, pendingChanges } from '../bulletin/bindings'
import { exportPdf } from '../bulletin/exportPdf'
import { gather } from '../bulletin/fromLiturgy'
import { bulletinRepository } from '../bulletin/repository'
import { createBulletin } from '../bulletin/templates'
import { loadPdf } from '../components/worship/pdf'
import type { Song } from '../../shared/songs'

/**
 * The website (ecc-manila.org/what-to-expect) shows the bulletin in a US Letter frame (8.5 × 11)
 * with object-fit: cover, so an A4 page would lose its top and bottom. The website cover is
 * therefore Letter-shaped at 300 DPI, with the whole A4 page fitted inside and centred on white.
 */
export const WEBSITE_ASPECT = 8.5 / 11
export const COVER_WIDTH = 2550
export const COVER_HEIGHT = 3300
/** True when an image of this size would be cropped by the website's Letter frame (over 1% off). */
export const croppedOnWebsite = (width: number, height: number) => Math.abs(width / height - WEBSITE_ASPECT) / WEBSITE_ASPECT > 0.01

export interface PreparedFile {
  blob: Blob
  name: string
  size: number
  sha256: string
  width?: number
  height?: number
  pageCount?: number
}

export async function sha256(blob: Blob): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/**
 * The bulletin's front cover as a PNG, made by the Bulletin module's own pipeline: the saved
 * Ordinary Sunday bulletin for the date (with its customizations, and linked fields that were not
 * edited by hand brought up to date) or a new one filled from the liturgy, exported to PDF with
 * its fonts and images, and only the front page rasterized. The other pages are never needed.
 */
export async function renderCover(date: string, find: (title: string) => Song | undefined, stage: (s: string) => void): Promise<PreparedFile> {
  stage('Retrieving finalized liturgy…')
  const [saved, gathered] = await Promise.all([bulletinRepository.get(date, 'ordinary'), gather(date, find)])
  stage('Mapping bulletin information…')
  let doc = saved?.document ?? createBulletin('ordinary', gathered.content)
  if (saved) {
    const fresh = pendingChanges(doc, gathered.content).filter((c) => !c.overridden)
    doc = applyChanges(doc, gathered.content, new Set(fresh.map((c) => c.element.id)))
  }
  const front = doc.pages.findIndex((p) => p.role === 'front')
  if (front < 0) throw new Error('This bulletin has no front cover.')

  stage('Rendering bulletin cover…')
  const pdf = await loadPdf(new Blob([(await exportPdf(doc, 'reading')) as BlobPart], { type: 'application/pdf' }))
  try {
    const page = await pdf.getPage(front + 1)
    const base = page.getViewport({ scale: 1 })
    // Fit the whole page inside the Letter-shaped cover (whichever side limits), centred.
    const viewport = page.getViewport({ scale: Math.min(COVER_WIDTH / base.width, COVER_HEIGHT / base.height) })
    stage('Preparing high-resolution image…')
    const pageCanvas = document.createElement('canvas')
    pageCanvas.width = Math.round(viewport.width)
    pageCanvas.height = Math.round(viewport.height)
    const pctx = pageCanvas.getContext('2d')!
    pctx.fillStyle = '#ffffff'
    pctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height)
    await page.render({ canvas: pageCanvas, viewport, background: '#ffffff' }).promise
    const canvas = document.createElement('canvas')
    canvas.width = COVER_WIDTH
    canvas.height = COVER_HEIGHT
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, COVER_WIDTH, COVER_HEIGHT)
    ctx.drawImage(pageCanvas, Math.round((COVER_WIDTH - pageCanvas.width) / 2), Math.round((COVER_HEIGHT - pageCanvas.height) / 2))
    pageCanvas.width = pageCanvas.height = 0
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('The cover could not be drawn.'))), 'image/png'))
    canvas.width = canvas.height = 0
    return { blob, name: `ECCM-Bulletin-${date}-Cover.png`, size: blob.size, sha256: await sha256(blob), width: COVER_WIDTH, height: COVER_HEIGHT }
  } finally {
    void pdf.loadingTask.destroy()
  }
}

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

/** A chosen PNG, checked by its own signature and decoded for its dimensions. Bytes untouched. */
export async function preparePng(file: File): Promise<PreparedFile> {
  const head = new Uint8Array(await file.slice(0, 8).arrayBuffer())
  if (!PNG.every((b, i) => head[i] === b)) throw new Error('This file is not a PNG image. Export the cover as PNG and try again.')
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error('This PNG could not be read. It may be damaged.')
  })
  const { width, height } = bitmap
  bitmap.close()
  return { blob: file, name: file.name, size: file.size, sha256: await sha256(file), width, height }
}

/** A chosen PDF, checked by its signature and opened for its page count and first page. Bytes untouched. */
export async function preparePdf(file: File): Promise<PreparedFile & { preview: Blob }> {
  const head = new TextDecoder('latin1').decode(new Uint8Array(await file.slice(0, 1024).arrayBuffer()))
  if (!head.includes('%PDF-')) throw new Error('This file is not a PDF. Export the complete bulletin as PDF and try again.')
  const pdf = await loadPdf(file).catch(() => {
    throw new Error('This PDF could not be opened. It may be damaged or password-protected.')
  })
  try {
    const page = await pdf.getPage(1)
    const base = page.getViewport({ scale: 1 })
    const viewport = page.getViewport({ scale: 900 / Math.max(base.width, base.height) })
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(viewport.width)
    canvas.height = Math.round(viewport.height)
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    await page.render({ canvas, viewport, background: '#ffffff' }).promise
    const preview = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Preview failed.'))), 'image/png'))
    return { blob: file, name: file.name, size: file.size, sha256: await sha256(file), pageCount: pdf.numPages, preview }
  } finally {
    void pdf.loadingTask.destroy()
  }
}
