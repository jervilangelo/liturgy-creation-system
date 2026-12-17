import { useEffect, useRef, useState } from 'react'
import { ChevronDown, MessagesSquare, PanelRightClose } from 'lucide-react'
import { PreviousMinutes } from './PreviousMinutes'
import './mom.css'

const MIN = 280
const MAX = 560
const DEFAULT = 340
const read = (key: string) => {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
const write = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* storage disabled: the choice lasts for this page */
  }
}

/**
 * Previous MOM beside the Scripture, as in Apple Books' side panel: collapsible, resizable by
 * dragging or with the arrow keys, scrolling on its own. Width and state stay on this device.
 * The reading column only changes width; annotated pages keep their saved layout.
 */
export function MomPane() {
  const [open, setOpen] = useState(() => read('study-mom') !== 'closed')
  const [width, setWidth] = useState(() => {
    const saved = Number(read('study-mom-width'))
    return saved >= MIN && saved <= MAX ? saved : DEFAULT
  })
  const drag = useRef<{ x: number; width: number } | null>(null)
  useEffect(() => write('study-mom', open ? 'open' : 'closed'), [open])
  useEffect(() => write('study-mom-width', String(width)), [width])
  const clamp = (n: number) => Math.min(MAX, Math.max(MIN, Math.round(n)))

  if (!open)
    return (
      <aside className="study-mom is-collapsed" aria-label="Previous MOM">
        <button type="button" className="study-btn mom-expand" onClick={() => setOpen(true)} title="Show Previous MOM" aria-expanded={false}>
          <MessagesSquare size={17} aria-hidden="true" />
          <span>MOM</span>
        </button>
      </aside>
    )
  return (
    <aside className="study-mom" aria-labelledby="mom-title" style={{ width: `min(${width}px, 34vw)` }}>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize Previous MOM"
        aria-valuemin={MIN}
        aria-valuemax={MAX}
        aria-valuenow={width}
        tabIndex={0}
        className="mom-resize"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          drag.current = { x: e.clientX, width }
        }}
        onPointerMove={(e) => {
          if (drag.current) setWidth(clamp(drag.current.width + drag.current.x - e.clientX))
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        onDoubleClick={() => setWidth(DEFAULT)}
        onKeyDown={(e) => {
          const step = e.shiftKey ? 48 : 16
          if (e.key === 'ArrowLeft') setWidth((w) => clamp(w + step))
          else if (e.key === 'ArrowRight') setWidth((w) => clamp(w - step))
          else if (e.key === 'Home') setWidth(MAX)
          else if (e.key === 'End') setWidth(MIN)
          else return
          e.preventDefault()
        }}
      />
      <header className="mom-head">
        <h2 id="mom-title">Previous MOM</h2>
        <button type="button" className="study-btn" onClick={() => setOpen(false)} title="Hide Previous MOM" aria-label="Hide Previous MOM" aria-expanded>
          <PanelRightClose size={17} aria-hidden="true" />
        </button>
      </header>
      <div className="mom-content">
        <PreviousMinutes />
      </div>
    </aside>
  )
}

/** Below the Scripture on smaller screens: a disclosure that loads the minutes when opened. */
export function MomDisclosure() {
  const [open, setOpen] = useState(false)
  return (
    <details className="mom-disclosure" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <MessagesSquare size={17} aria-hidden="true" />
        Previous MOM
        <ChevronDown size={16} aria-hidden="true" className="mom-chevron" />
      </summary>
      {open && (
        <div className="mom-content">
          <PreviousMinutes />
        </div>
      )}
    </details>
  )
}
