import { Download, TriangleAlert } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { POSTER } from '../poster/config'
import { buildPosterContent } from '../poster/content'
import { drawPoster, exportPoster, loadPosterAssets, posterFileName, posterLayout, type PosterAssets } from '../poster/render'
import type { FieldValues, LiturgyTemplate } from '../types/liturgy'
import { secondaryButton } from './ActionButtons'
import { Activity } from './Skeleton'

interface Props {
  template: LiturgyTemplate
  date: string
  values: FieldValues
}

/**
 * Live poster from the form state. The preview and the PNG are drawn by the same function
 * from the same layout; the preview just scales the canvas down.
 */
export default function PosterPreview({ template, date, values }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [assets, setAssets] = useState<PosterAssets | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [downloading, setDownloading] = useState(false)

  useEffect(() => {
    let live = true
    loadPosterAssets()
      .then((a) => live && setAssets(a))
      .catch((e: Error) => live && setError(e.message))
    return () => {
      live = false
    }
  }, [])

  const content = useMemo(() => buildPosterContent(template, date, values), [template, date, values])
  const layout = useMemo(() => (assets ? posterLayout(content, assets) : null), [content, assets])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !layout || !assets) return
    const draw = () => {
      const px = Math.min(POSTER.size, Math.round(canvas.clientWidth * Math.min(window.devicePixelRatio || 1, 2)))
      if (!px) return
      if (canvas.width !== px) canvas.width = canvas.height = px
      const ctx = canvas.getContext('2d')!
      ctx.setTransform(px / POSTER.size, 0, 0, px / POSTER.size, 0, 0)
      drawPoster(ctx, layout, assets)
    }
    // ResizeObserver delivers the initial size too. Draw once before paint.
    const observer = new ResizeObserver(draw)
    observer.observe(canvas)
    return () => {
      observer.disconnect()
    }
  }, [layout, assets])

  const download = async () => {
    if (!layout || !assets) return
    setDownloading(true)
    try {
      const blob = await exportPoster(layout, assets)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = posterFileName(date)
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div className="poster-preview">
      {/* On desktop the stage takes the panel's remaining height and the square fits inside it. */}
      <div className="poster-stage">
      <div className="poster-frame relative aspect-square w-full overflow-hidden rounded-md bg-[#3b3832]">
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={`Order of Worship poster for ${content.date}`}
          className="block size-full"
        />
        {!layout && (
          <p className="absolute inset-0 flex items-center justify-center gap-2.5 px-6 text-center text-sm text-white/80">
            {!error && <Activity />}
            {error ? `Poster unavailable: ${error}` : 'Preparing the poster…'}
          </p>
        )}
      </div>
      </div>

      {layout && !layout.readable && (
        <p role="status" className="mt-3 flex items-start gap-2 rounded-md border border-notice-line bg-notice-bg px-3 py-2 text-[13px] text-notice-ink">
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" strokeWidth={2} />
          {layout.overflow
            ? 'This liturgy is too long to fit the poster comfortably. Some lines may run close to the edge; consider shorter entries.'
            : 'The text was made smaller to fit this liturgy. Check that it is still easy to read.'}
        </p>
      )}

      <button
        type="button"
        onClick={download}
        disabled={!layout || downloading}
        title="PNG, 3000 × 3000 px"
        className={`${secondaryButton} mt-4 w-full`}
      >
        <Download aria-hidden="true" className="size-4" strokeWidth={1.75} />
        {downloading ? 'Preparing PNG…' : 'Download Poster'}
      </button>
    </div>
  )
}
