import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { fitText, type Measure } from './layout'
import { markEdited } from './bindings'
import { CSS_FAMILY } from './fonts'
import { PageSvg } from './PageSvg'
import type { Element, Page, Para, Run, TextElement } from './model'

const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const
type Handle = (typeof HANDLES)[number]
const SNAP = 5

const escape = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
function toHtml(paras: Para[]) {
  return paras
    .map(
      (p) =>
        '<div>' +
        (p.runs
          .map((r) => {
            const style = [r.bold && 'font-weight:700', r.italic && 'font-style:italic', r.underline && 'text-decoration:underline', r.sup && 'vertical-align:super;font-size:60%', r.color && `color:${r.color}`]
              .filter(Boolean)
              .join(';')
            return style ? `<span style="${style}">${escape(r.text)}</span>` : escape(r.text)
          })
          .join('') || '<br>') +
        '</div>',
    )
    .join('')
}
/** Rich text back from the inline editor: paragraphs of runs, keeping bold, italic, underline and superscript. */
function fromHtml(root: HTMLElement): Para[] {
  const paras: Para[] = []
  let current: Run[] = []
  const flush = () => {
    paras.push({ runs: current.length ? current : [{ text: '' }] })
    current = []
  }
  const walk = (node: Node, inherited: Omit<Run, 'text'>) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = (node.textContent ?? '').replace(/ /g, ' ')
      if (!text) return
      const last = current.at(-1)
      const same = last && (['bold', 'italic', 'underline', 'sup'] as const).every((k) => !!last[k] === !!inherited[k]) && last.color === inherited.color
      if (same) last.text += text
      else current.push({ text, ...inherited })
      return
    }
    if (!(node instanceof HTMLElement)) return
    if (node.tagName === 'BR') return flush()
    const s = node.style
    const style: Omit<Run, 'text'> = {
      ...inherited,
      ...((node.tagName === 'B' || node.tagName === 'STRONG' || Number(s.fontWeight) >= 600 || s.fontWeight === 'bold') && { bold: true }),
      ...((node.tagName === 'I' || node.tagName === 'EM' || s.fontStyle === 'italic') && { italic: true }),
      ...((node.tagName === 'U' || s.textDecoration.includes('underline')) && { underline: true }),
      ...((node.tagName === 'SUP' || s.verticalAlign === 'super') && { sup: true }),
      ...(s.color && { color: s.color }),
    }
    const block = node !== root && (node.tagName === 'DIV' || node.tagName === 'P')
    if (block && current.length) flush()
    node.childNodes.forEach((c) => walk(c, style))
    if (block) flush()
  }
  walk(root, {})
  if (current.length) flush()
  return paras.length ? paras : [{ runs: [{ text: '' }] }]
}

/** Inline rich text: double-click a text box to type in place; formatting buttons act on the selection. */
function InlineEditor({ e, zoom, onDone }: { e: TextElement; zoom: number; onDone: (paras: Para[] | null) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.innerHTML = toHtml(e.paragraphs)
    el.focus()
    const range = document.createRange()
    range.selectNodeContents(el)
    range.collapse(false)
    getSelection()?.removeAllRanges()
    getSelection()?.addRange(range)
  }, [e.paragraphs])
  const s = e.style
  return (
    <div
      ref={ref}
      className="inline-editor"
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-multiline
      aria-label={`Edit ${e.name ?? 'text'}`}
      data-inline-editor
      style={{
        left: e.x * zoom,
        top: e.y * zoom,
        width: e.w * zoom,
        minHeight: e.h * zoom,
        fontFamily: CSS_FAMILY[s.font],
        fontSize: s.size * zoom,
        lineHeight: s.lineHeight,
        textAlign: s.align,
        fontWeight: s.bold ? 700 : 400,
        fontStyle: s.italic ? 'italic' : 'normal',
        color: s.color,
        letterSpacing: (s.letterSpacing || 0) * zoom,
      }}
      onKeyDown={(ev) => {
        if (ev.key === 'Escape') {
          ev.preventDefault()
          onDone(null)
        }
        ev.stopPropagation()
      }}
      onBlur={(ev) => {
        if (ev.relatedTarget instanceof HTMLElement && ev.relatedTarget.closest('[data-format-bar]')) return
        onDone(fromHtml(ref.current!))
      }}
    />
  )
}

export interface CanvasProps {
  page: Page
  size: { w: number; h: number }
  number?: number
  measure: Measure
  where: Map<string, number>
  zoom: number
  selected: string | null
  editing: string | null
  setSelected: (id: string | null) => void
  setEditing: (id: string | null) => void
  onElement: (next: Element, group?: string) => void
}

/** The editable page: drawn by the shared renderer, with selection, guides and handles on top. */
export function Canvas({ page, size, number, measure, where, zoom, selected, editing, setSelected, setEditing, onElement }: CanvasProps) {
  const drag = useRef<{ id: string; handle: Handle | 'move'; x: number; y: number; start: Element } | null>(null)
  const [guides, setGuides] = useState<{ x: number[]; y: number[] }>({ x: [], y: [] })
  const overflowing = useMemo(
    () => new Set(page.elements.filter((e): e is TextElement => e.type === 'text' && fitText(e, measure).overflow).map((e) => e.id)),
    [page.elements, measure],
  )

  function snap(e: Element, nx: number, ny: number) {
    const xs = [0, 45, size.w / 2, size.w - 45, size.w]
    const ys = [0, size.h / 2, size.h]
    for (const o of page.elements)
      if (o.id !== e.id) {
        xs.push(o.x, o.x + o.w / 2, o.x + o.w)
        ys.push(o.y, o.y + o.h / 2, o.y + o.h)
      }
    const gx: number[] = []
    const gy: number[] = []
    const tol = SNAP / zoom
    for (const [edge, off] of [[nx, 0], [nx + e.w / 2, e.w / 2], [nx + e.w, e.w]] as const) {
      const hit = xs.find((v) => Math.abs(v - edge) < tol)
      if (hit !== undefined && !gx.length) {
        nx = hit - off
        gx.push(hit)
      }
    }
    for (const [edge, off] of [[ny, 0], [ny + e.h / 2, e.h / 2], [ny + e.h, e.h]] as const) {
      const hit = ys.find((v) => Math.abs(v - edge) < tol)
      if (hit !== undefined && !gy.length) {
        ny = hit - off
        gy.push(hit)
      }
    }
    setGuides({ x: gx, y: gy })
    return [nx, ny]
  }

  function down(ev: ReactPointerEvent, e: Element, handle: Handle | 'move') {
    ev.stopPropagation()
    setSelected(e.id)
    if (e.locked || editing) return
    ;(ev.target as HTMLElement).setPointerCapture(ev.pointerId)
    drag.current = { id: e.id, handle, x: ev.clientX, y: ev.clientY, start: e }
  }
  function move(ev: ReactPointerEvent) {
    const d = drag.current
    if (!d) return
    const dx = (ev.clientX - d.x) / zoom
    const dy = (ev.clientY - d.y) / zoom
    const s = d.start
    if (d.handle === 'move') {
      const [x, y] = snap(s, s.x + dx, s.y + dy)
      onElement({ ...s, x, y }, 'move:' + s.id)
      return
    }
    let { x, y, w, h } = s
    if (d.handle.includes('e')) w = Math.max(8, s.w + dx)
    if (d.handle.includes('s')) h = Math.max(s.type === 'line' ? 0 : 8, s.h + dy)
    if (d.handle.includes('w')) {
      w = Math.max(8, s.w - dx)
      x = s.x + s.w - w
    }
    if (d.handle.includes('n')) {
      h = Math.max(8, s.h - dy)
      y = s.y + s.h - h
    }
    onElement({ ...s, x, y, w, h }, 'resize:' + s.id)
  }
  function up() {
    drag.current = null
    setGuides({ x: [], y: [] })
  }

  const editingEl = page.elements.find((e) => e.id === editing && e.type === 'text') as TextElement | undefined
  return (
    <div className="bulletin-canvas" style={{ width: size.w * zoom, height: size.h * zoom }} onPointerDown={() => !editing && setSelected(null)}>
      <PageSvg page={page} size={size} number={number} measure={measure} where={where} />
      <div className="canvas-overlay" onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        {page.elements.map((e) => {
          const isSel = e.id === selected
          const line = e.type === 'line'
          return (
            <div
              key={e.id}
              className={'element-box' + (isSel ? ' is-selected' : '') + (e.locked ? ' is-locked' : '') + (overflowing.has(e.id) ? ' is-overflow' : '') + (line ? ' is-line' : '')}
              style={{ left: e.x * zoom - (line ? 3 : 0), top: e.y * zoom - (line && !e.h ? 3 : 0), width: Math.max(e.w * zoom, line ? 6 : 1), height: Math.max(e.h * zoom, line ? 6 : 1) }}
              onPointerDown={(ev) => down(ev, e, 'move')}
              onDoubleClick={() => e.type === 'text' && setEditing(e.id)}
              title={e.locked ? `${e.name ?? 'Element'} (locked)` : e.name}
            >
              {overflowing.has(e.id) && <span className="overflow-tag">Text overflows</span>}
              {isSel &&
                !e.locked &&
                !editing &&
                HANDLES.filter((hd) => !line || hd === 'e' || hd === 'w' || (e.h > 0 && (hd === 'n' || hd === 's'))).map((hd) => (
                  <span key={hd} className={'handle h-' + hd} onPointerDown={(ev) => down(ev, e, hd)} />
                ))}
            </div>
          )
        })}
        {guides.x.map((x) => (
          <span key={'x' + x} className="guide guide-x" style={{ left: x * zoom }} />
        ))}
        {guides.y.map((y) => (
          <span key={'y' + y} className="guide guide-y" style={{ top: y * zoom }} />
        ))}
        {editingEl && (
          <InlineEditor
            key={editingEl.id}
            e={editingEl}
            zoom={zoom}
            onDone={(paras) => {
              setEditing(null)
              if (paras) onElement(markEdited({ ...editingEl, paragraphs: paras }))
            }}
          />
        )}
      </div>
    </div>
  )
}
