import { useEffect, useRef, useState } from 'react'
import { setPaper, usePaper } from '../../services/appearance'
import { setPrefs, usePrefs } from '../../services/readingPrefs'

export function ReadingPrefs() {
  const p = usePrefs()
  const paper = usePaper()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const down = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      setOpen(false)
      ref.current?.querySelector<HTMLElement>('button')?.focus()
    }
    document.addEventListener('pointerdown', down)
    document.addEventListener('keydown', key, true)
    return () => {
      document.removeEventListener('pointerdown', down)
      document.removeEventListener('keydown', key, true)
    }
  }, [open])
  return (
    <div ref={ref} className="sr-pop-anchor">
      <button type="button" className="sr-icon sr-aa" aria-label="Reading preferences" title="Reading preferences" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span aria-hidden="true">Aa</span>
      </button>
      {open && (
        <div className="sr-menu sr-prefs" role="dialog" aria-label="Reading preferences">
          <div className="sr-pref-row">
            <span>Text size</span>
            <div className="sr-stepper">
              <button type="button" aria-label="Smaller text" disabled={p.size <= 15} onClick={() => setPrefs({ size: p.size - 1 })}><span className="text-[12px]">A</span></button>
              <output aria-live="polite">{p.size}</output>
              <button type="button" aria-label="Larger text" disabled={p.size >= 28} onClick={() => setPrefs({ size: p.size + 1 })}><span className="text-[17px]">A</span></button>
            </div>
          </div>
          <div className="sr-pref-row">
            <span>Line spacing</span>
            <div className="sr-seg sr-seg-small" role="radiogroup" aria-label="Line spacing">
              {([['Tight', 1.55], ['Normal', 1.75], ['Loose', 2]] as const).map(([t, v]) => (
                <button key={t} type="button" role="radio" aria-checked={p.leading === v} onClick={() => setPrefs({ leading: v })}>{t}</button>
              ))}
            </div>
          </div>
          <div className="sr-pref-row">
            <span>Width</span>
            <div className="sr-seg sr-seg-small" role="radiogroup" aria-label="Reading width">
              {(['narrow', 'medium', 'wide'] as const).map((w) => (
                <button key={w} type="button" role="radio" aria-checked={p.width === w} onClick={() => setPrefs({ width: w })}>{w[0].toUpperCase() + w.slice(1)}</button>
              ))}
            </div>
          </div>
          <label className="sr-pref-check"><span>Verse numbers</span><input type="checkbox" checked={p.verses} onChange={(e) => setPrefs({ verses: e.target.checked })} /></label>
          <label className="sr-pref-check"><span>Section headings</span><input type="checkbox" checked={p.headings} onChange={(e) => setPrefs({ headings: e.target.checked })} /></label>
          <label className="sr-pref-check"><span>Paper page <small>(light page for dark ink)</small></span><input type="checkbox" checked={paper} onChange={(e) => setPaper(e.target.checked)} /></label>
        </div>
      )}
    </div>
  )
}
