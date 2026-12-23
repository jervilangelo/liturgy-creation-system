import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { commit, useAnnotations, type Frame } from '../../services/annotations'
import { addSample, arrowHead, bounds, hits, inkPath, PRESETS, type InkTool, type Item, type Point, type ShapeTool, type TextItem } from '../../utils/freehand'
import { PassageText } from '../scripture/PassageModal'

export type AnnTool = 'read' | 'select' | InkTool | ShapeTool | 'text' | 'eraser' | 'laser'
export interface AnnSettings { tool: AnnTool; color: string; highlight: string; thickness: number; opacity: number; eraser: number; fontSize: number; smooth: number }
const INK_TOOLS: readonly string[] = ['fine', 'pen', 'marker', 'highlight', 'underline']
const SHAPE_TOOLS: readonly string[] = ['ellipse', 'rect', 'line', 'arrow']

const uid = () => crypto.randomUUID()
/** The printable text width, 168 mm in CSS pixels: the export is zoomed to it when printed. */
const PRINT_WIDTH = (168 * 96) / 25.4

/** The passage text itself, in the reader's own themed HTML, re-rendered only when it or the layout changes. */
const Text = memo(function Text({ text, canonical, frame }: { text: string; canonical: string; frame: Frame }) {
  return (
    <div className="ap-text" data-verses={frame.verses ? 'on' : 'off'} data-headings={frame.headings ? 'on' : 'off'}
      style={{ '--passage-size': frame.size + 'px', '--passage-leading': String(frame.leading) } as CSSProperties}>
      <PassageText text={text} canonical={canonical} />
    </div>
  )
})

const ShapeEl = memo(function ShapeEl({ item, selected }: { item: Exclude<Item, TextItem>; selected: boolean }) {
  const d = useMemo(() => (item.kind === 'ink' ? inkPath(item) : ''), [item])
  const t = item.dx || item.dy ? `translate(${item.dx} ${item.dy})` : undefined
  const common = { 'data-ann': item.id, transform: t, className: selected ? 'is-selected' : undefined }
  if (item.kind === 'ink') return <path {...common} d={d} fill={item.color} opacity={item.opacity} />
  const stroke = { stroke: item.color, strokeWidth: item.size, opacity: item.opacity, fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
  const { x1, y1, x2, y2 } = item
  if (item.kind === 'ellipse') return <ellipse {...common} {...stroke} cx={(x1 + x2) / 2} cy={(y1 + y2) / 2} rx={Math.abs(x2 - x1) / 2} ry={Math.abs(y2 - y1) / 2} />
  if (item.kind === 'rect') return <rect {...common} {...stroke} x={Math.min(x1, x2)} y={Math.min(y1, y2)} width={Math.abs(x2 - x1)} height={Math.abs(y2 - y1)} rx={4} />
  return (
    <g {...common} {...stroke}>
      <line x1={x1} y1={y1} x2={x2} y2={y2} />
      {item.kind === 'arrow' && <path d={arrowHead(x1, y1, x2, y2, item.size)} />}
    </g>
  )
})

/**
 * The passage with its annotations: highlights in an SVG layer beneath the text (so they never
 * dim it, in any theme), ink and shapes in an SVG layer above it, text notes and the laser on top.
 * While a passage has marks its layout is held fixed and scaled to fit, so marks stay on their words
 * through scrolling, zoom, resizing and fullscreen.
 */
export function AnnotatedPassage({ pageKey, text, canonical, live, settings, readOnly = false, zoom = 1, selected = null, onSelect, fit = false }: {
  pageKey: string
  text: string
  canonical: string
  /** The layout the reader would use now (applies while the passage has no marks). */
  live: Omit<Frame, 'width'> & { maxWidth: number }
  settings: AnnSettings
  readOnly?: boolean
  /** Presentation scale. */
  zoom?: number
  selected?: string | null
  onSelect?: (id: string | null) => void
  /** Export: scale the frame to fill the available width (up or down). */
  fit?: boolean
}) {
  const { items, frame: stored } = useAnnotations(pageKey)
  const outer = useRef<HTMLDivElement>(null)
  const surface = useRef<HTMLDivElement>(null)
  const liveInk = useRef<SVGPathElement>(null)
  const liveHighlight = useRef<SVGPathElement>(null)
  const liveShape = useRef<SVGGElement>(null)
  const laser = useRef<SVGGElement>(null)
  const [avail, setAvail] = useState(0)
  /** Room beside the text, in screen pixels, out to the edges of the reading area: marks can go there too. */
  const [pad, setPad] = useState({ l: 0, r: 0 })
  const frameEl = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState(0)
  const [editing, setEditing] = useState<string | null>(null)
  const [draft, setDraft] = useState<TextItem | null>(null)
  const gesture = useRef<null | { pointer: number; kind: string; points: Point[]; start: [number, number]; end: [number, number]; frame: number; pressure: boolean; moved: boolean; erased: Set<string>; target?: Item }>(null)
  const trail = useRef<{ x: number; y: number; t: number }[]>([])
  const laserFrame = useRef(0)

  useLayoutEffect(() => {
    const el = outer.current
    if (!el) return
    const ro = new ResizeObserver(() => setAvail(el.clientWidth))
    ro.observe(el)
    setAvail(el.clientWidth)
    return () => ro.disconnect()
  }, [])
  const liveFrame: Frame = { width: Math.max(280, Math.min(avail || live.maxWidth, live.maxWidth * zoom)), size: Math.round(live.size * zoom * 10) / 10, leading: live.leading, verses: live.verses, headings: live.headings }
  const frame = stored ?? liveFrame
  const scale = !avail ? 1 : fit ? avail / frame.width : stored ? Math.min(avail / frame.width, zoom) : 1
  useLayoutEffect(() => {
    const el = surface.current
    if (!el) return
    const ro = new ResizeObserver(() => setHeight(el.offsetHeight))
    ro.observe(el)
    setHeight(el.offsetHeight)
    return () => ro.disconnect()
  }, [frame.width, frame.size])
  useLayoutEffect(() => {
    const el = frameEl.current
    const area = outer.current?.closest<HTMLElement>('.sr-reader') ?? null
    if (fit || !el || !area) return
    const measure = () => {
      const f = el.getBoundingClientRect()
      const a = area.getBoundingClientRect()
      const l = Math.max(0, Math.floor(f.left - a.left))
      const r = Math.max(0, Math.floor(a.right - f.right))
      setPad((p) => (p.l === l && p.r === r ? p : { l, r }))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(area)
    ro.observe(el)
    return () => ro.disconnect()
  }, [fit, scale, frame.width])

  const tool = readOnly ? 'read' : settings.tool
  const toPoint = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = surface.current!.getBoundingClientRect()
    const s = r.width / frame.width || 1
    return [(e.clientX - r.left) / s, (e.clientY - r.top) / s]
  }
  const save = (next: Item[]) => commit(pageKey, next, frame)
  const topHit = (x: number, y: number, radius: number) => [...items].reverse().find((it) => hits(it, x, y, radius))
  const inkSettings = (t: InkTool) => ({ smooth: settings.smooth, size: PRESETS[t].size * settings.thickness, opacity: settings.opacity * PRESETS[t].opacity, color: t === 'highlight' ? settings.highlight : settings.color })

  // Keyboard: delete the selected mark.
  useEffect(() => {
    if (readOnly || !selected) return
    const key = (e: KeyboardEvent) => {
      if ((e.key === 'Delete' || e.key === 'Backspace') && !(e.target as HTMLElement).closest('input,textarea,[contenteditable]')) {
        e.preventDefault()
        save(items.filter((i) => i.id !== selected))
        onSelect?.(null)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  useEffect(() => () => cancelAnimationFrame(laserFrame.current), [])

  const drawLaser = () => {
    const now = performance.now()
    trail.current = trail.current.filter((p) => now - p.t < 650)
    const g = laser.current
    if (g) {
      const pts = trail.current
      g.innerHTML = pts.slice(1).map((p, i) => {
        const a = pts[i]
        const life = 1 - (now - p.t) / 650
        return `<line x1="${a.x}" y1="${a.y}" x2="${p.x}" y2="${p.y}" stroke="#ff3b30" stroke-width="${3 + life * 5}" stroke-linecap="round" opacity="${life}"/>`
      }).join('') + (pts.length ? `<circle cx="${pts[pts.length - 1].x}" cy="${pts[pts.length - 1].y}" r="7" fill="#ff3b30" opacity="${Math.max(0, 1 - (now - pts[pts.length - 1].t) / 650)}"/>` : '')
    }
    laserFrame.current = trail.current.length ? requestAnimationFrame(drawLaser) : 0
  }

  const renderLive = () => {
    const g = gesture.current
    if (!g) return
    g.frame = 0
    if (INK_TOOLS.includes(g.kind)) {
      const s = inkSettings(g.kind as InkTool)
      const el = g.kind === 'highlight' ? liveHighlight.current : liveInk.current
      el?.setAttribute('d', inkPath({ tool: g.kind as InkTool, points: g.points, size: s.size, pressure: g.pressure, smooth: s.smooth }, false))
      el?.setAttribute('fill', s.color)
      el?.setAttribute('opacity', String(s.opacity))
    } else if (SHAPE_TOOLS.includes(g.kind) && liveShape.current) {
      const [x1, y1] = g.start
      const [x2, y2] = g.end
      const st = `stroke="${settings.color}" stroke-width="${3 * settings.thickness}" opacity="${settings.opacity}" fill="none" stroke-linecap="round" stroke-linejoin="round"`
      liveShape.current.innerHTML = g.kind === 'ellipse' ? `<ellipse cx="${(x1 + x2) / 2}" cy="${(y1 + y2) / 2}" rx="${Math.abs(x2 - x1) / 2}" ry="${Math.abs(y2 - y1) / 2}" ${st}/>`
        : g.kind === 'rect' ? `<rect x="${Math.min(x1, x2)}" y="${Math.min(y1, y2)}" width="${Math.abs(x2 - x1)}" height="${Math.abs(y2 - y1)}" rx="4" ${st}/>`
        : `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" ${st}/>` + (g.kind === 'arrow' ? `<path d="${arrowHead(x1, y1, x2, y2, 3 * settings.thickness)}" ${st}/>` : '')
    } else if (g.kind === 'move' && g.target) {
      const dx = g.end[0] - g.start[0]
      const dy = g.end[1] - g.start[1]
      surface.current?.querySelectorAll<SVGElement | HTMLElement>(`[data-ann="${g.target.id}"]`).forEach((el) => {
        if (el instanceof SVGElement) el.setAttribute('transform', `translate(${g.target!.dx + dx} ${g.target!.dy + dy})`)
        else el.style.transform = `translate(${dx}px, ${dy}px)`
      })
    }
  }
  const schedule = () => {
    const g = gesture.current
    if (g && !g.frame) g.frame = requestAnimationFrame(renderLive)
  }

  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (tool === 'read' || !e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return
    if ((e.target as HTMLElement).closest('.ap-note textarea, .ap-note-actions')) return
    const [x, y] = toPoint(e)
    if (tool === 'text') {
      const hit = topHit(x, y, 4)
      if (hit?.kind === 'text') { setEditing(hit.id); return }
      e.preventDefault()
      const note: TextItem = { id: uid(), kind: 'text', x: Math.max(-pad.l / scale, Math.min(x, frame.width + pad.r / scale - 220)), y, w: 220, text: '', fontSize: settings.fontSize, color: settings.color, dx: 0, dy: 0 }
      setDraft(note)
      setEditing(note.id)
      return
    }
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    const pressure = e.pointerType === 'pen' && e.pressure > 0 && e.pressure !== 0.5
    if (tool === 'laser') {
      trail.current.push({ x, y, t: performance.now() })
      if (!laserFrame.current) laserFrame.current = requestAnimationFrame(drawLaser)
      gesture.current = { pointer: e.pointerId, kind: 'laser', points: [], start: [x, y], end: [x, y], frame: 0, pressure, moved: false, erased: new Set() }
      return
    }
    if (tool === 'select') {
      const hit = topHit(x, y, 6)
      onSelect?.(hit?.id ?? null)
      if (hit) gesture.current = { pointer: e.pointerId, kind: 'move', points: [], start: [x, y], end: [x, y], frame: 0, pressure, moved: false, erased: new Set(), target: hit }
      return
    }
    gesture.current = { pointer: e.pointerId, kind: tool, points: [], start: [x, y], end: [x, y], frame: 0, pressure, moved: false, erased: new Set() }
    onMove(e)
  }
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = gesture.current
    if (!g || g.pointer !== e.pointerId) return
    // Coalesced events keep fast strokes continuous where the browser offers them.
    const events = e.nativeEvent.getCoalescedEvents?.() ?? []
    for (const ev of events.length ? events : [e.nativeEvent]) {
      const [x, y] = toPoint(ev)
      g.end = [x, y]
      if (Math.hypot(x - g.start[0], y - g.start[1]) > 2) g.moved = true
      if (g.kind === 'laser') trail.current.push({ x, y, t: performance.now() })
      else if (INK_TOOLS.includes(g.kind)) addSample(g.points, x, y, g.pressure ? ev.pressure || 0.5 : 0.5)
      else if (g.kind === 'eraser') {
        for (const it of items) if (!g.erased.has(it.id) && hits(it, x, y, settings.eraser)) {
          g.erased.add(it.id)
          surface.current?.querySelectorAll<HTMLElement | SVGElement>(`[data-ann="${it.id}"]`).forEach((el) => (el.style.opacity = '0.15'))
        }
      }
    }
    if (g.kind === 'laser' && !laserFrame.current) laserFrame.current = requestAnimationFrame(drawLaser)
    schedule()
  }
  const onUp = (e: ReactPointerEvent<HTMLDivElement>, cancel = false) => {
    const g = gesture.current
    if (!g || g.pointer !== e.pointerId) return
    gesture.current = null
    cancelAnimationFrame(g.frame)
    liveInk.current?.removeAttribute('d')
    liveHighlight.current?.removeAttribute('d')
    if (liveShape.current) liveShape.current.innerHTML = ''
    if (cancel || g.kind === 'laser') return
    if (INK_TOOLS.includes(g.kind)) {
      const [x, y] = toPoint(e)
      addSample(g.points, x, y, g.pressure ? e.pressure || 0.5 : 0.5)
      if (!g.points.length) return
      const s = inkSettings(g.kind as InkTool)
      save([...items, { id: uid(), kind: 'ink', tool: g.kind as InkTool, points: g.points, size: s.size, opacity: s.opacity, pressure: g.pressure, smooth: s.smooth, color: s.color, dx: 0, dy: 0 }])
    } else if (SHAPE_TOOLS.includes(g.kind)) {
      if (Math.hypot(g.end[0] - g.start[0], g.end[1] - g.start[1]) < 6) return
      save([...items, { id: uid(), kind: g.kind as ShapeTool, x1: g.start[0], y1: g.start[1], x2: g.end[0], y2: g.end[1], size: 3 * settings.thickness, opacity: settings.opacity, color: settings.color, dx: 0, dy: 0 }])
    } else if (g.kind === 'eraser') {
      if (g.erased.size) save(items.filter((i) => !g.erased.has(i.id)))
    } else if (g.kind === 'move' && g.target && g.moved) {
      const dx = g.end[0] - g.start[0]
      const dy = g.end[1] - g.start[1]
      save(items.map((i) => (i.id === g.target!.id ? { ...i, dx: i.dx + dx, dy: i.dy + dy } : i)))
    } else if (g.kind === 'move' && g.target?.kind === 'text') setEditing(g.target.id)
  }

  const finishNote = (note: TextItem, value: string, width: number) => {
    setEditing(null)
    setDraft(null)
    const exists = items.some((i) => i.id === note.id)
    const text = value.replace(/\s+$/, '')
    if (!text) {
      if (exists) save(items.filter((i) => i.id !== note.id))
      return
    }
    if (exists && note.text === text && Math.abs(note.w - width) < 2) return
    const next = { ...note, text, w: Math.max(80, Math.min(width, frame.width)) }
    save(exists ? items.map((i) => (i.id === note.id ? next : i)) : [...items, next])
  }

  const below = items.filter((i) => i.kind === 'ink' && i.tool === 'highlight')
  const above = items.filter((i) => i.kind !== 'text' && !(i.kind === 'ink' && i.tool === 'highlight')) as Exclude<Item, TextItem>[]
  const notes = [...(items.filter((i) => i.kind === 'text') as TextItem[]), ...(draft ? [draft] : [])]
  const w = frame.width
  const h = Math.max(height, 40)
  // The export widens its page to take in any marks drawn in the margins.
  const span = fit ? items.reduce((m, it) => { const b = bounds(it); return { l: Math.min(m.l, b.x), r: Math.max(m.r, b.x + b.w) } }, { l: 0, r: w }) : { l: 0, r: w }
  const fitScale = fit && avail ? avail / (span.r - span.l) : 1
  return (
    <div ref={outer} className="ap-outer">
      {/* The export uses CSS zoom so printed pages break between lines; the reader uses a transform. */}
      <div ref={frameEl} className="ap-frame" style={(fit ? { width: span.r - span.l, paddingLeft: -span.l, paddingRight: span.r - w, zoom: fitScale, '--ap-print-zoom': PRINT_WIDTH / (span.r - span.l) } : { width: w * scale, height: h * scale }) as CSSProperties}>
        <div ref={surface} className={'ap-surface tool-' + tool} style={{ width: w, transform: !fit && scale !== 1 ? `scale(${scale})` : undefined, touchAction: tool === 'read' ? 'auto' : 'none' }}
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={(e) => onUp(e)} onPointerCancel={(e) => onUp(e, true)} onLostPointerCapture={(e) => onUp(e)}>
          {!readOnly && <div className="ap-pad" style={{ left: -pad.l / scale, right: -pad.r / scale }} aria-hidden="true" />}
          <svg className="ap-layer ap-under" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
            {below.map((it) => <ShapeEl key={it.id} item={it as Exclude<Item, TextItem>} selected={selected === it.id} />)}
            <path ref={liveHighlight} />
          </svg>
          <Text text={text} canonical={canonical} frame={frame} />
          <svg className="ap-layer ap-over" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
            {above.map((it) => <ShapeEl key={it.id} item={it} selected={selected === it.id} />)}
            <path ref={liveInk} />
            <g ref={liveShape} />
            {selected && (() => {
              const it = items.find((i) => i.id === selected)
              if (!it || it.kind === 'text') return null
              const b = bounds(it)
              return <rect className="ap-selection" x={b.x - 4} y={b.y - 4} width={b.w + 8} height={b.h + 8} rx={6} />
            })()}
          </svg>
          {notes.map((n) => (
            <div key={n.id} data-ann={n.id} className={'ap-note' + (selected === n.id ? ' is-selected' : '') + (editing === n.id ? ' is-editing' : '')}
              style={{ left: n.x + n.dx, top: n.y + n.dy, width: n.w, color: n.color, fontSize: n.fontSize, borderColor: n.color }}>
              {editing === n.id && !readOnly ? (
                <textarea autoFocus defaultValue={n.text} aria-label="Annotation note" placeholder="Type a note…" style={{ fontSize: n.fontSize }}
                  onKeyDown={(e) => { if (e.key === 'Escape') (e.target as HTMLTextAreaElement).blur() }}
                  onBlur={(e) => finishNote(n, e.currentTarget.value, e.currentTarget.parentElement!.offsetWidth)} />
              ) : <div className="ap-note-text">{n.text}</div>}
            </div>
          ))}
          <svg className="ap-layer ap-laser" width={w} height={h} aria-hidden="true"><g ref={laser} /></svg>
        </div>
      </div>
    </div>
  )
}
