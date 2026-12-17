import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Download, Maximize, Minimize, Minus, Plus } from 'lucide-react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { download } from '../../utils/worship'
import { bucket, loadPdf } from './pdf'
export function PdfViewer({ path, title }: { path: string; title: string }) {
  const [doc, setDoc] = useState<PDFDocumentProxy>()
  const [file, setFile] = useState<Blob>()
  const [page, setPage] = useState(1)
  const [zoom, setZoom] = useState(1)
  const [full, setFull] = useState(false)
  const [failed, setFailed] = useState(false)
  const [attempt, retry] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [width, setWidth] = useState(0)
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
  useEffect(() => {
    let active = true
    let loaded: PDFDocumentProxy | undefined

    async function get() {
      const { data } = await bucket!.download(path)
      if (!data) throw Error()
      if (!active) return
      setFile(data)
      loaded = await loadPdf(data)
      if (!active) {
        void loaded.loadingTask.destroy()
        return
      }
      setDoc(loaded)
    }
    void get().catch(() => {
      if (active) setFailed(true)
    })
    return () => {
      active = false
      void loaded?.loadingTask.destroy()
    }
  }, [path, attempt])
  useEffect(() => {
    if (!doc || !width) return
    let active = true
    let cancel: (() => void) | undefined
    void doc
      .getPage(page)
      .then((p) => {
        if (!active || !canvas.current) return
        const el = canvas.current
        box.current?.scrollTo(0, 0)
        const base = p.getViewport({ scale: 1 })
        const size = Math.max(1, width - 24) * zoom
        const viewport = p.getViewport({
          scale: Math.min(
            (size * Math.min(window.devicePixelRatio, 2)) / base.width,
            4096 / Math.max(base.width, base.height),
          ),
        })
        el.width = viewport.width
        el.height = viewport.height
        el.style.width = size + 'px'
        const task = p.render({ canvas: el, viewport })
        cancel = () => task.cancel()
        return task.promise
      })
      .catch(() => {
        if (active) setFailed(true)
      })
    return () => {
      active = false
      cancel?.()
    }
  }, [doc, page, zoom, width])
  function fullscreen() {
    if (document.fullscreenElement) {
      void document.exitFullscreen()
      return
    }
    if (full || !panel.current?.requestFullscreen) {
      setFull(!full)
      return
    }
    void panel.current.requestFullscreen().catch(() => setFull(true))
  }
  return (
    <div ref={panel} className={'pdf-panel ' + (full ? 'pdf-full' : '')}>
      <div className="pdf-controls">
        <button aria-label="Previous page" disabled={!doc || page === 1} onClick={() => setPage(page - 1)}>
          <ChevronLeft />
        </button>
        <span aria-live="polite">{doc ? page + ' / ' + doc.numPages : '—'}</span>
        <button aria-label="Next page" disabled={!doc || page === doc.numPages} onClick={() => setPage(page + 1)}>
          <ChevronRight />
        </button>
        <button aria-label="Zoom out" disabled={!doc || zoom <= 0.5} onClick={() => setZoom(zoom - 0.25)}>
          <Minus />
        </button>
        <button aria-label="Fit width" onClick={() => setZoom(1)}>
          {Math.round(zoom * 100)}%
        </button>
        <button aria-label="Zoom in" disabled={!doc || zoom >= 3} onClick={() => setZoom(zoom + 0.25)}>
          <Plus />
        </button>
        <button
          aria-label="Download PDF"
          title="Download PDF"
          disabled={!file}
          onClick={() => file && download(file, title + '.pdf')}
        >
          <Download />
        </button>
        <button aria-label={full ? 'Exit fullscreen' : 'Fullscreen'} onClick={fullscreen}>
          {full ? <Minimize /> : <Maximize />}
        </button>
      </div>
      <div ref={box} className="pdf-scroll">
        {failed ? (
          <p role="alert">
            Could not open this PDF.{' '}
            <button
              className="underline"
              onClick={() => {
                setFailed(false)
                setDoc(undefined)
                retry((n) => n + 1)
              }}
            >
              Retry
            </button>
          </p>
        ) : !doc ? (
          <p role="status">Opening chord sheet…</p>
        ) : null}
        <canvas ref={canvas} hidden={!doc || failed} aria-label={title + ', page ' + page} />
      </div>
    </div>
  )
}
