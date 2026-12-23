import { ArrowUpRight, BookOpen, Circle, Download, Eraser, Highlighter, Minus, MousePointer2, Pen, PenTool, Presentation, Redo2, Square, Trash2, Type, Underline, Undo2, Zap, ChevronDown } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { commit, redo, undo, useAnnotations } from '../../services/annotations'
import type { AnnSettings, AnnTool } from './AnnotatedPassage'

const COLORS: [string, string][] = [['Red', '#e5484d'], ['Yellow', '#ffd60a'], ['Blue', '#3e8cff'], ['Green', '#30a46c'], ['Orange', '#f76b15'], ['Purple', '#8e4ec6'], ['White', '#ffffff'], ['Black', '#1b1b1b']]
const PENS: [AnnTool, string][] = [['fine', 'Fine pen'], ['pen', 'Standard pen'], ['marker', 'Marker']]
const SHAPES: [AnnTool, string, typeof Circle][] = [['ellipse', 'Circle / ellipse', Circle], ['rect', 'Rectangle', Square], ['line', 'Straight line', Minus], ['arrow', 'Arrow', ArrowUpRight]]
const KEYS: Record<string, AnnTool> = { r: 'read', v: 'select', p: 'pen', h: 'highlight', u: 'underline', o: 'ellipse', t: 'text', e: 'eraser', l: 'laser' }

function Menu({ label, icon, active, children }: { label: string; icon: ReactNode; active: boolean; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const down = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    const key = (e: KeyboardEvent) => e.key === 'Escape' && (e.stopPropagation(), setOpen(false))
    document.addEventListener('pointerdown', down)
    document.addEventListener('keydown', key, true)
    return () => {
      document.removeEventListener('pointerdown', down)
      document.removeEventListener('keydown', key, true)
    }
  }, [open])
  return (
    <div ref={ref} className="at-menu-anchor">
      <button type="button" className="at-btn at-split" aria-label={label} title={label} aria-pressed={active} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {icon}<ChevronDown size={11} aria-hidden="true" />
      </button>
      {open && <div className="at-pop" role="menu">{children(() => setOpen(false))}</div>}
    </div>
  )
}

/** The annotation tools. Compact by default; menus hold pen types, shapes and style. */
export function AnnotationToolbar({ pageKey, settings, onChange, selected, onSelect, onDownload, onPresent, presenting, canDownload }: {
  pageKey: string
  settings: AnnSettings
  onChange: (s: AnnSettings) => void
  selected: string | null
  onSelect: (id: string | null) => void
  onDownload: () => void
  onPresent: () => void
  presenting: boolean
  canDownload: boolean
}) {
  const { items, canUndo, canRedo } = useAnnotations(pageKey)
  const [confirmClear, setConfirmClear] = useState(false)
  const set = (patch: Partial<AnnSettings>) => onChange({ ...settings, ...patch })
  const tool = settings.tool
  const pick = (t: AnnTool) => { set({ tool: t }); if (t !== 'select') onSelect(null) }
  const selectedItem = items.find((i) => i.id === selected)

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]') || (e.target as HTMLElement).closest('input,textarea,select,[contenteditable]')) return
      if (e.ctrlKey || e.metaKey) {
        if (e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(pageKey); else undo(pageKey) }
        else if (e.key.toLowerCase() === 'y') { e.preventDefault(); redo(pageKey) }
        return
      }
      if (e.altKey) return
      const t = KEYS[e.key.toLowerCase()]
      if (t) pick(t)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })

  const recolor = (color: string) => {
    if (selectedItem) commit(pageKey, items.map((i) => (i.id === selectedItem.id ? { ...i, color } : i)))
    if (tool === 'highlight') set({ highlight: color })
    else set({ color })
  }
  const btn = (t: AnnTool, label: string, icon: ReactNode, key?: string) => (
    <button type="button" className="at-btn" aria-label={label} title={label + (key ? ` (${key})` : '')} aria-pressed={tool === t} onClick={() => pick(t)}>{icon}</button>
  )
  const penTool = (['fine', 'pen', 'marker'] as AnnTool[]).includes(tool)
  const shapeTool = (['ellipse', 'rect', 'line', 'arrow'] as AnnTool[]).includes(tool)
  const current = tool === 'highlight' ? settings.highlight : selectedItem?.color ?? settings.color
  return (
    <div className="at-bar" role="toolbar" aria-label="Annotation tools">
      <div className="at-group">
        {btn('read', 'Reader', <BookOpen size={17} />, 'R')}
        {btn('select', 'Select and move', <MousePointer2 size={17} />, 'V')}
        <Menu label="Pens" active={penTool} icon={tool === 'marker' ? <PenTool size={17} /> : <Pen size={17} />}>
          {(close) => PENS.map(([t, label]) => (
            <button key={t} type="button" role="menuitemradio" aria-checked={tool === t} onClick={() => { pick(t); close() }}>
              <span className={'at-pen-sample is-' + t} style={{ background: settings.color }} aria-hidden="true" />{label}
            </button>
          ))}
        </Menu>
        {btn('highlight', 'Highlighter', <Highlighter size={17} />, 'H')}
        {btn('underline', 'Underline', <Underline size={17} />, 'U')}
        <Menu label="Shapes" active={shapeTool} icon={(() => { const S = SHAPES.find((s) => s[0] === tool)?.[2] ?? Circle; return <S size={17} /> })()}>
          {(close) => SHAPES.map(([t, label, Icon]) => (
            <button key={t} type="button" role="menuitemradio" aria-checked={tool === t} onClick={() => { pick(t); close() }}><Icon size={16} aria-hidden="true" />{label}</button>
          ))}
        </Menu>
        {btn('text', 'Text note', <Type size={17} />, 'T')}
        {btn('eraser', 'Eraser', <Eraser size={17} />, 'E')}
        {btn('laser', 'Laser pointer (not kept)', <Zap size={17} />, 'L')}
      </div>
      <div className="at-group">
        <Menu label="Color and thickness" active={false} icon={<span className="at-swatch" style={{ background: current }} aria-hidden="true" />}>
          {() => (
            <div className="at-style">
              <div className="at-colors" role="radiogroup" aria-label="Color">
                {COLORS.map(([name, c]) => (
                  <button key={c} type="button" role="radio" aria-checked={current === c} aria-label={name} title={name} onClick={() => recolor(c)}>
                    <span style={{ background: c }} />
                  </button>
                ))}
              </div>
              <label className="at-range"><span>Thickness</span><input type="range" min={0.5} max={2.5} step={0.1} value={settings.thickness} onChange={(e) => set({ thickness: +e.target.value })} /></label>
              {(['fine', 'pen', 'marker', 'highlight'] as AnnTool[]).includes(tool) && <label className="at-range"><span>Smoothness</span><input type="range" min={0} max={1} step={0.05} value={settings.smooth} onChange={(e) => set({ smooth: +e.target.value })} /></label>}
              <label className="at-range"><span>Opacity</span><input type="range" min={0.2} max={1} step={0.05} value={settings.opacity} onChange={(e) => set({ opacity: +e.target.value })} /></label>
              {tool === 'eraser' && <label className="at-range"><span>Eraser size</span><input type="range" min={4} max={30} step={1} value={settings.eraser} onChange={(e) => set({ eraser: +e.target.value })} /></label>}
              {tool === 'text' && <label className="at-range"><span>Text size</span><input type="range" min={12} max={30} step={1} value={settings.fontSize} onChange={(e) => set({ fontSize: +e.target.value })} /></label>}
              {selectedItem && <p className="at-hint">Changes the selected mark too.</p>}
            </div>
          )}
        </Menu>
        <button type="button" className="at-btn" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!canUndo} onClick={() => undo(pageKey)}><Undo2 size={16} /></button>
        <button type="button" className="at-btn" aria-label="Redo" title="Redo (Ctrl+Shift+Z)" disabled={!canRedo} onClick={() => redo(pageKey)}><Redo2 size={16} /></button>
        {confirmClear ? (
          <span className="at-confirm">
            <button type="button" className="at-btn at-danger" onClick={() => { commit(pageKey, []); setConfirmClear(false); onSelect(null) }}>Clear all</button>
            <button type="button" className="at-btn" onClick={() => setConfirmClear(false)}>Keep</button>
          </span>
        ) : <button type="button" className="at-btn" aria-label="Clear all annotations" title="Clear all" disabled={!items.length} onClick={() => setConfirmClear(true)}><Trash2 size={16} /></button>}
        <button type="button" className="at-btn" aria-label="Download study" title="Download study (PDF)" disabled={!canDownload} onClick={onDownload}><Download size={16} /></button>
        {!presenting && <button type="button" className="at-btn" aria-label="Presentation mode" title="Presentation mode" onClick={onPresent}><Presentation size={16} /></button>}
      </div>
    </div>
  )
}
