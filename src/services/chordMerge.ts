import type { PDFDocument } from 'pdf-lib'
import type { ChordFile, ChordSheet } from '../../shared/chords'

export interface ChordJob {
  title: string
  sheet: ChordSheet
  load: (file: ChordFile) => Promise<Blob>
}
export type Prepared = { title: string; docs: PDFDocument[] } | { title: string; error: string }

const lib = () => import('pdf-lib')

function reason(error: unknown): string {
  const e = error as Error & { status?: number }
  if (e?.name === 'EncryptedPDFError' || /encrypt/i.test(e?.message ?? '')) return 'Password-protected PDF'
  if (typeof e?.status === 'number') return e.message || 'Could not retrieve from Google Drive'
  return 'Not a readable PDF'
}

/** One source document per file. Scans (JPEG/PNG) become a page of their own size, embedded as is. */
async function open(file: ChordFile, blob: Blob): Promise<PDFDocument> {
  const { PDFDocument } = await lib()
  const bytes = new Uint8Array(await blob.arrayBuffer())
  if (file.mimeType === 'application/pdf') return PDFDocument.load(bytes, { updateMetadata: false })
  const doc = await PDFDocument.create()
  const image = file.mimeType === 'image/png' ? await doc.embedPng(bytes) : await doc.embedJpg(bytes)
  doc.addPage([image.width, image.height]).drawImage(image, { x: 0, y: 0, width: image.width, height: image.height })
  return doc
}

/**
 * Retrieves and opens every sheet, three at a time. Results keep the setlist order whatever
 * finishes first; a failure is reported for its song, never dropped.
 */
export async function prepareChords(jobs: ChordJob[], progress: (done: number) => void): Promise<Prepared[]> {
  const results: Prepared[] = new Array(jobs.length)
  let next = 0
  let done = 0
  async function worker() {
    while (next < jobs.length) {
      const i = next++
      const { title, sheet, load } = jobs[i]
      try {
        const docs = []
        for (const file of sheet.files) docs.push(await open(file, await load(file)))
        results[i] = { title, docs }
      } catch (error) {
        results[i] = { title, error: reason(error) }
      }
      progress(++done)
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, jobs.length) }, worker))
  return results
}

/** Copies every page unchanged (size, rotation, text, images) into one document, in order. */
export async function mergeChords(prepared: Prepared[]): Promise<Blob> {
  const { PDFDocument } = await lib()
  const out = await PDFDocument.create()
  for (const item of prepared) {
    if (!('docs' in item)) continue
    for (const doc of item.docs) for (const page of await out.copyPages(doc, doc.getPageIndices())) out.addPage(page)
  }
  if (!out.getPageCount()) throw new Error('No pages to merge')
  return new Blob([(await out.save()) as Uint8Array<ArrayBuffer>], { type: 'application/pdf' })
}

export const chordsFileName = (date: string) => `ECCM-Worship-Chords-${date}.pdf`
