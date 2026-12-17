import { expect, it } from 'vitest'
import { PDFDocument, degrees } from 'pdf-lib'
import type { ChordFile, ChordSheet } from '../../shared/chords'
import { chordsFileName, mergeChords, prepareChords, type ChordJob } from './chordMerge'

const at = '2026-12-17T05:00:00Z'
async function pdf(sizes: [number, number][], rotate = 0) {
  const doc = await PDFDocument.create()
  for (const size of sizes) doc.addPage(size).setRotation(degrees(rotate))
  return new Blob([(await doc.save()) as Uint8Array<ArrayBuffer>], { type: 'application/pdf' })
}
const file = (id: string): ChordFile => ({ id, name: id + '.pdf', mimeType: 'application/pdf', createdTime: at, modifiedTime: at, size: 1, folder: '' })
const sheet = (...ids: string[]): ChordSheet => ({ id: ids[0], name: ids[0], kind: 'pdf', files: ids.map(file), modifiedTime: at, folder: '' })

it('merges every page in setlist order, keeping sizes and orientation', async () => {
  const blobs: Record<string, Blob> = {
    a: await pdf([[612, 792], [612, 792]]),
    b1: await pdf([[842, 595]]),
    b2: await pdf([[595, 842]], 90),
    c: await pdf([[500, 500]]),
  }
  // The first song arrives last; order must still follow the setlist.
  const delays: Record<string, number> = { a: 30, b1: 0, b2: 0, c: 5 }
  const load = (f: ChordFile) => new Promise<Blob>((r) => setTimeout(() => r(blobs[f.id]), delays[f.id]))
  const jobs: ChordJob[] = [
    { title: 'A', sheet: sheet('a'), load },
    { title: 'B', sheet: sheet('b1', 'b2'), load },
    { title: 'C', sheet: sheet('c'), load },
  ]
  const progress: number[] = []
  const prepared = await prepareChords(jobs, (n) => progress.push(n))
  expect(progress).toEqual([1, 2, 3])
  const merged = await PDFDocument.load(new Uint8Array(await (await mergeChords(prepared)).arrayBuffer()))
  expect(merged.getPages().map((p) => [p.getWidth(), p.getHeight(), p.getRotation().angle])).toEqual([
    [612, 792, 0],
    [612, 792, 0],
    [842, 595, 0],
    [595, 842, 90],
    [500, 500, 0],
  ])
})

it('reports unreadable and unavailable files for their song instead of dropping them', async () => {
  const good = await pdf([[612, 792]])
  const jobs: ChordJob[] = [
    { title: 'Good', sheet: sheet('g'), load: async () => good },
    { title: 'Broken', sheet: sheet('x'), load: async () => new Blob(['not a pdf']) },
    { title: 'Gone', sheet: sheet('y'), load: async () => Promise.reject(Object.assign(new Error('This file is no longer in the chord folder.'), { status: 404 })) },
  ]
  const prepared = await prepareChords(jobs, () => {})
  expect(prepared.map((p) => ('error' in p ? [p.title, p.error] : [p.title, 'ok']))).toEqual([
    ['Good', 'ok'],
    ['Broken', 'Not a readable PDF'],
    ['Gone', 'This file is no longer in the chord folder.'],
  ])
  const merged = await PDFDocument.load(new Uint8Array(await (await mergeChords(prepared)).arrayBuffer()))
  expect(merged.getPageCount()).toBe(1)
  await expect(mergeChords(prepared.slice(1))).rejects.toThrow()
})

it('names the download after the service date', () => {
  expect(chordsFileName('2027-01-10')).toBe('ECCM-Worship-Chords-2027-01-10.pdf')
})
