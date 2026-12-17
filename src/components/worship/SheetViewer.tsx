import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Download, ExternalLink, Maximize, Minimize, Minus, Plus } from 'lucide-react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { ChordFile, ChordSheet } from '../../../shared/chords'
import { driveFileUrl } from '../../../shared/chords'
import { download } from '../../utils/worship'
import { Bar, Skeleton } from '../Skeleton'
import { loadPdf } from './pdf'

const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' }

/**
 * One chord sheet: the pages of its PDFs in order ("Title", "Title(1)"…), or scanned pages. Zoom, pages, fullscreen,
 * download and Open in Google Drive, in a Preview-style toolbar. Keyed by the caller so a
 * different song or a replaced file starts fresh.
 */
export function SheetViewer({
  sheet,
  title,
  load,
  inDrive = true,
}: {
  sheet: ChordSheet
  title: string
  load: (file: ChordFile) => Promise<Blob>
  inDrive?: boolean
}) {
  // Fixed for this mount: the caller keys the viewer by sheetVersion, so a re-listed
  // but unchanged sheet keeps its loaded pages.
  const [files] = useState(sheet.files)
  const [docs, setDocs] = useState<PDFDocumentProxy[]>()
  const [blobs, setBlobs] = useState<Blob[]>([])
  const [image, setImage] = useState<{ part: number; url: string }>()
  const [page, setPage] = useState(1)
  const [zoom, setZoom] = useState(1)
  const [full, setFull] = useState(false)
  const [failed, setFailed] = useState('')
  const [attempt, retry] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [width, setWidth] = useState(0)
  const pdf = sheet.kind === 'pdf'
  // Each page as [file index, page in that file].
  const map: [number, number][] = pdf
    ? (docs ?? []).flatMap((d, i) => Array.from({ length: d.numPages }, (_, p): [number, number] => [i, p + 1]))
    : files.map((_, i): [number, number] => [i, 1])
  const pages = map.length
  const [part, partPage] = map[page - 1] ?? [0, 1]
  const current = files[part]
  const blob = blobs[part]
  const doc = docs?.[part]
  const shown = image?.part === part ? image.url : undefined
  const ready = pdf ? !!docs : !!shown
  const size = Math.max(1, width - 32) * zoom

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(box.current!)
    const change = () => setFull(document.fullscreenElement === panel.current)
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFull(false)
    }
    document.addEventListener('fullscreenchange', change)
    document.addEventListener('keydown', escape)
    return () => {
      observer.disconnect()
      document.removeEventListener('fullscreenchange', change)
      document.removeEventListener('keydown', escape)
    }
  }, [])

  // Every PDF of the sheet, once.
  useEffect(() => {
    if (!pdf) return
    let active = true
    const loaded: PDFDocumentProxy[] = []
    async function get() {
      const data = await Promise.all(files.map((f) => load(f)))
      if (!active) return
      setBlobs(data)
      for (const blob of data) {
        loaded.push(await loadPdf(blob))
        if (!active) return
      }
      setDocs(loaded)
    }
    void get().catch((error: Error) => {
      if (active) setFailed(error.message || 'Could not open this chord sheet.')
    })
    return () => {
      active = false
      for (const d of loaded) void d.loadingTask.destroy()
    }
  }, [files, pdf, load, attempt])

  // Scans load one page at a time, as each is shown.
  useEffect(() => {
    if (pdf) return
    let active = true
    let url: string | undefined
    load(current)
      .then((data) => {
        if (!active) return
        setBlobs((b) => Object.assign([...b], { [part]: data }))
        url = URL.createObjectURL(data)
        setImage({ part, url })
      })
      .catch((error: Error) => {
        if (active) setFailed(error.message || 'Could not open this chord sheet.')
      })
    return () => {
      active = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [current, part, pdf, load, attempt])

  useEffect(() => {
    if (!doc || !width) return
    let active = true
    let cancel: (() => void) | undefined
    void doc
      .getPage(partPage)
      .then((p) => {
        if (!active || !canvas.current) return
        const el = canvas.current
        box.current?.scrollTo(0, 0)
        const base = p.getViewport({ scale: 1 })
        const viewport = p.getViewport({
          scale: Math.min((size * Math.min(window.devicePixelRatio, 2)) / base.width, 4096 / Math.max(base.width, base.height)),
        })
        el.width = viewport.width
        el.height = viewport.height
        el.style.width = size + 'px'
        const task = p.render({ canvas: el, viewport })
        cancel = () => task.cancel()
        return task.promise
      })
      .catch(() => {
        if (active) setFailed('Could not show this page.')
      })
    return () => {
      active = false
      cancel?.()
    }
  }, [doc, partPage, page, size, width])

  function fullscreen() {
    if (document.fullscreenElement) return void document.exitFullscreen()
    if (full || !panel.current?.requestFullscreen) return setFull(!full)
    void panel.current.requestFullscreen().catch(() => setFull(true))
  }
  const go = (n: number) => {
    if (n >= 1 && n <= pages) {
      setPage(n)
      box.current?.scrollTo(0, 0)
    }
  }
  const zoomTo = (z: number) => setZoom(Math.min(3, Math.max(0.5, Math.round(z * 4) / 4)))
  function save() {
    if (!blob) return
    const suffix = files.length > 1 ? (pdf ? ` (part ${part + 1})` : ` (page ${page})`) : ''
    download(blob, title + suffix + '.' + (pdf ? 'pdf' : (EXT[current.mimeType] ?? 'jpg')))
  }

  return (
    <div
      ref={panel}
      className={'pdf-panel ' + (full ? 'pdf-full' : '')}
      onKeyDown={(e) => {
        if (e.target instanceof HTMLInputElement) return
        if (e.key === 'ArrowLeft' || e.key === 'PageUp') go(page - 1)
        else if (e.key === 'ArrowRight' || e.key === 'PageDown') go(page + 1)
        else if (e.key === '+' || e.key === '=') zoomTo(zoom + 0.25)
        else if (e.key === '-') zoomTo(zoom - 0.25)
        else return
        e.preventDefault()
      }}
    >
      <div className="pdf-controls" role="toolbar" aria-label="Chord sheet">
        <div className="pdf-group">
          <button aria-label="Previous page" title="Previous page" disabled={page <= 1} onClick={() => go(page - 1)}>
            <ChevronLeft />
          </button>
          <span aria-live="polite" aria-label={pages ? `Page ${page} of ${pages}` : undefined}>
            {pages ? page + ' / ' + pages : '–'}
          </span>
          <button aria-label="Next page" title="Next page" disabled={page >= pages} onClick={() => go(page + 1)}>
            <ChevronRight />
          </button>
        </div>
        <div className="pdf-group">
          <button aria-label="Zoom out" title="Zoom out" disabled={!ready || zoom <= 0.5} onClick={() => zoomTo(zoom - 0.25)}>
            <Minus />
          </button>
          <button aria-label="Fit width" title="Fit width" className="pdf-zoom" onClick={() => setZoom(1)}>
            {Math.round(zoom * 100)}%
          </button>
          <button aria-label="Zoom in" title="Zoom in" disabled={!ready || zoom >= 3} onClick={() => zoomTo(zoom + 0.25)}>
            <Plus />
          </button>
        </div>
        <div className="pdf-group">
          <button aria-label="Download" title="Download" disabled={!blob} onClick={save}>
            <Download />
          </button>
          {inDrive && (
            <a
              href={driveFileUrl(current.id)}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Open in Google Drive"
              title="Open in Google Drive"
            >
              <ExternalLink />
            </a>
          )}
          <button aria-label={full ? 'Exit fullscreen' : 'Fullscreen'} title={full ? 'Exit fullscreen' : 'Fullscreen'} onClick={fullscreen}>
            {full ? <Minimize /> : <Maximize />}
          </button>
        </div>
      </div>
      <div ref={box} className="pdf-scroll" tabIndex={0} aria-label={title + ' chord sheet'}>
        {failed ? (
          <div className="pdf-message" role="alert">
            <p>{failed}</p>
            <button
              className="underline"
              onClick={() => {
                setDocs(undefined)
                setFailed('')
                retry((n) => n + 1)
              }}
            >
              Retry
            </button>
          </div>
        ) : !ready ? (
<Skeleton label="Opening chord sheet…" className="pdf-page-skeleton">
                <Bar kind="block" h="100%" />
              </Skeleton>
        ) : null}
        {pdf ? (
          <canvas ref={canvas} hidden={!docs || !!failed} aria-label={`${title}, page ${page}`} />
        ) : (
          shown &&
          !failed && <img src={shown} alt={`${title}, page ${page}`} style={{ width: size }} draggable={false} />
        )}
      </div>
    </div>
  )
}
