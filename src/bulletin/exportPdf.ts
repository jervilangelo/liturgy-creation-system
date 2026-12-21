import type { PDFDocument as Doc, PDFFont, PDFImage, PDFPage } from 'pdf-lib'
import { ICONS, imageUrl, isIcon } from './assets'
import { fontKey, loadFonts, type FontKey } from './fonts'
import { contentPages, impose, resolvePageRef } from './imposition'
import { fitText } from './layout'
import { pageNumbers, type BulletinDoc, type Page } from './model'
import { FOLIO_BASELINE } from './PageSvg'
import { FOLIO_BLUE } from './templates'
import { APP_NAME } from '../config/brand'

export type ExportMode = 'booklet' | 'reading'
export const fileName = (date: string, mode: ExportMode) => `ECCM-Bulletin-${date}${mode === 'reading' ? '-Reading' : ''}.pdf`

const rgb = async (hex: string) => {
  const { rgb } = await import('pdf-lib')
  const n = parseInt(hex.replace('#', '').slice(0, 6).padEnd(6, '0'), 16)
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255)
}

/**
 * Vector PDF from the same layout the editor shows: text stays selectable with Charis SIL and
 * Arimo embedded (subset), lines stay lines, images are embedded at their own resolution.
 * Booklet: imposed print sheets (Ordinary Sunday: six A2 sheets in the reference order).
 * Reading: one logical page per PDF page, in reading order.
 */
export async function exportPdf(doc: BulletinDoc, mode: ExportMode): Promise<Uint8Array> {
  const [{ PDFDocument, pushGraphicsState, popGraphicsState, setCharacterSpacing }, fontkit, fonts] = await Promise.all([
    import('pdf-lib'),
    import('@pdf-lib/fontkit').then((m) => m.default),
    loadFonts(),
  ])
  const pdf: Doc = await PDFDocument.create()
  pdf.registerFontkit(fontkit)
  pdf.setTitle(`ECCM Bulletin ${doc.serviceDate}`)
  pdf.setCreator(APP_NAME)
  const embedded = new Map<FontKey, PDFFont>()
  const font = async (k: FontKey) => {
    if (!embedded.has(k)) embedded.set(k, await pdf.embedFont(fonts.bytes[k].slice(0), { subset: true }))
    return embedded.get(k)!
  }
  const images = new Map<string, PDFImage>()
  const picture = async (src: string) => {
    if (!images.has(src)) {
      const bytes = new Uint8Array(await (await fetch(imageUrl(src))).arrayBuffer())
      const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8
      images.set(src, jpeg ? await pdf.embedJpg(bytes) : await pdf.embedPng(bytes))
    }
    return images.get(src)!
  }
  const { w: W, h: H } = doc.pageSize
  const numbers = pageNumbers(doc)
  const where = contentPages(doc)

  async function draw(target: PDFPage, page: Page, dx: number) {
    for (const e of page.elements) {
      if (e.type === 'line') {
        target.drawLine({ start: { x: dx + e.x, y: H - e.y }, end: { x: dx + e.x + e.w, y: H - e.y - e.h }, thickness: e.width, color: await rgb(e.stroke) })
      } else if (e.type === 'rect') {
        target.drawRectangle({
          x: dx + e.x,
          y: H - e.y - e.h,
          width: e.w,
          height: e.h,
          color: e.fill === 'none' ? undefined : await rgb(e.fill),
          borderColor: e.stroke ? await rgb(e.stroke) : undefined,
          borderWidth: e.strokeWidth,
        })
      } else if (e.type === 'rules') {
        for (let y = e.y; y <= e.y + e.h + 0.01; y += e.spacing)
          target.drawLine({ start: { x: dx + e.x, y: H - y }, end: { x: dx + e.x + e.w, y: H - y }, thickness: e.width, color: await rgb(e.stroke) })
      } else if (e.type === 'image') {
        if (isIcon(e.src)) {
          for (const d of ICONS[e.src] ?? [])
            target.drawSvgPath(d, { x: dx + e.x, y: H - e.y, scale: e.w / 24, borderColor: await rgb('#000000'), borderWidth: 1.8, borderLineCap: 1 })
        } else {
          const img = await picture(e.src)
          // Fit within the box keeping the image's proportions, as on screen.
          const k = Math.min(e.w / img.width, e.h / img.height)
          const w = img.width * k
          const h = img.height * k
          target.drawImage(img, { x: dx + e.x + (e.w - w) / 2, y: H - e.y - (e.h + h) / 2, width: w, height: h, opacity: e.opacity })
        }
      } else {
        const t = resolvePageRef(e, where)
        const layout = fitText(t, fonts.measure)
        for (const line of layout.lines)
          for (const s of line.segments) {
            const x = dx + t.x + line.colX + s.x
            const y = H - (t.y + line.y) + (s.sup ? s.size * 0.62 : 0)
            const color = await rgb(s.color)
            if (t.style.letterSpacing) target.pushOperators(pushGraphicsState(), setCharacterSpacing(t.style.letterSpacing))
            target.drawText(s.text, { x, y, size: s.size, font: await font(fontKey(s)), color, opacity: t.style.opacity })
            if (t.style.letterSpacing) target.pushOperators(popGraphicsState())
            if (s.underline) target.drawLine({ start: { x, y: y - s.size * 0.12 }, end: { x: x + s.width, y: y - s.size * 0.12 }, thickness: s.size * 0.05, color })
          }
      }
    }
    const n = numbers.get(page.id)
    if (page.numbered && n !== undefined) {
      const f = await font('arimo')
      const label = String(n)
      target.drawText(label, { x: dx + W / 2 - f.widthOfTextAtSize(label, 18.99) / 2, y: H - FOLIO_BASELINE, size: 18.99, font: f, color: await rgb(FOLIO_BLUE) })
    }
  }

  if (mode === 'reading') {
    for (const page of doc.pages) await draw(pdf.addPage([W, H]), page, 0)
  } else {
    for (const sheet of impose(doc)) {
      const side = pdf.addPage([W * 2, H])
      if (sheet.left) await draw(side, sheet.left, 0)
      if (sheet.right) await draw(side, sheet.right, W)
      // The two-up insert is cut in half: the reference marks the cut with a full-height rule.
      if (doc.imposition === 'two-up') side.drawLine({ start: { x: W, y: 0 }, end: { x: W, y: H }, thickness: 0.75, color: await rgb('#7f7f7f') })
    }
  }
  return pdf.save()
}
