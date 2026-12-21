import { AlertTriangle, Download, RotateCcw } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { longDate, pesos, type ScheduleRow } from '../../shared/kids'
import { primaryButton, secondaryButton } from '../components/ActionButtons'
import { Activity } from '../components/Skeleton'
import type { KidsData } from './api'
import { entryName, foodOf, foodText, type Extras } from './model'
import { drawPoster, loadPosterAssets, posterBlob, SIZE, type PosterContent } from './poster'

type Notify = (message: string, error?: boolean) => void

/** Poster values from the saved schedule. Edits here never change the schedule. */
function fromSchedule(r: ScheduleRow, data: KidsData, extras: Extras): PosterContent {
  const cancelled = r.kind === 'special'
  const food = r.date && !cancelled ? foodOf(r.date, data.menu, extras) : null
  const reason = /\(([^)]+)\)/.exec(r.label)?.[1] ?? (r.label.replace(/^no\s+class\s*/i, '') || r.title)
  return {
    kind: cancelled ? 'cancelled' : 'class',
    date: r.date ? longDate(r.date) : r.dateText,
    teacher: r.teacher,
    assistant: r.assistants,
    food: food && food.food !== null && food.source !== 'none' ? foodText(food) : '',
    lesson: r.lesson !== null ? String(r.lesson) : '',
    title: r.title,
    reason: cancelled ? reason : '',
    scale: 1,
  }
}

export function PosterTab({ data, extras, selectedId, onSelect, notify }: { data: KidsData; extras: Extras; selectedId: string | null; onSelect: (id: string) => void; notify: Notify }) {
  const choices = useMemo(
    () => data.schedule.rows.filter((r) => r.date && (r.kind === 'lesson' || (r.kind === 'special' && r.status === 'cancelled'))),
    [data.schedule.rows],
  )
  const fallback = choices.find((r) => r.date! >= data.today) ?? choices.at(-1)
  const row = choices.find((r) => r.id === selectedId) ?? fallback
  const saved = useMemo(() => (row ? fromSchedule(row, data, extras) : null), [row, data, extras])
  const [content, setContent] = useState<PosterContent | null>(saved)
  const [base, setBase] = useState<PosterContent | null>(saved)
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [overflow, setOverflow] = useState(false)
  const [exporting, setExporting] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  const logo = useRef<HTMLImageElement | null>(null)

  const edited = !!content && !!base && JSON.stringify({ ...content, scale: 1 }) !== JSON.stringify({ ...base, scale: 1 })
  const savedKey = JSON.stringify(saved)
  // A new class, or the schedule changing underneath (e.g. after rescheduling), updates the poster;
  // poster-only edits are kept until the person chooses to replace them.
  const [stale, setStale] = useState(false)
  const lastRow = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (!saved) return
    const switched = lastRow.current !== row?.id
    lastRow.current = row?.id
    if (switched || !edited) {
      setContent((c) => ({ ...saved, scale: c?.scale ?? 1 }))
      setBase(saved)
      setStale(false)
    } else setStale(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedKey, row?.id])

  useEffect(() => {
    let live = true
    loadPosterAssets().then((img) => {
      if (!live) return
      logo.current = img
      setState('ready')
    }, () => live && setState('failed'))
    return () => {
      live = false
    }
  }, [])

  useEffect(() => {
    const c = canvas.current
    if (state !== 'ready' || !c || !content || !logo.current) return
    const px = Math.round(c.clientWidth * Math.min(2, window.devicePixelRatio || 1)) || 600
    c.width = px
    c.height = px
    const ctx = c.getContext('2d')!
    ctx.setTransform(px / SIZE, 0, 0, px / SIZE, 0, 0)
    setOverflow(drawPoster(ctx, content, logo.current).overflow)
  }, [content, state])

  if (!row || !content) {
    return <div className="kids-empty"><AlertTriangle size={20} aria-hidden="true" /><div><strong>No dated classes yet</strong><span>Schedule a lesson to make its poster.</span></div></div>
  }
  const set = (patch: Partial<PosterContent>) => setContent({ ...content, ...patch })
  const fileName = `ECCM-Kids-Ministry-Schedule-${row.date}.png`

  async function download() {
    if (!content) return
    setExporting(true)
    try {
      const blob = await posterBlob(content)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = fileName
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 2000)
      notify('Poster downloaded.')
    } catch (e) {
      notify((e as Error).message, true)
    } finally {
      setExporting(false)
    }
  }

  const food = row.date && row.kind === 'lesson' ? foodOf(row.date, data.menu, extras) : null
  return (
    <div className="kids-poster">
      <div className="kids-poster-stage">
        {state === 'loading' && <div className="kids-poster-wait"><Activity /> Preparing your poster…</div>}
        {state === 'failed' && <p className="kids-banner is-error">The poster font or logo could not load. Check the connection and reopen this tab.</p>}
        <canvas ref={canvas} className="kids-poster-canvas" role="img" aria-label={`Kids Ministry Schedule poster for ${content.date}`} hidden={state !== 'ready'} />
      </div>
      <div className="kids-poster-controls">
        <div className="kids-poster-actions">
          <button type="button" className={primaryButton} disabled={state !== 'ready' || exporting} onClick={() => void download()}>
            <Download size={16} aria-hidden="true" /> {exporting ? 'Exporting…' : 'Download PNG'}
          </button>
          <button type="button" className={secondaryButton} disabled={!edited && content.scale === 1} onClick={() => { setContent({ ...saved!, scale: 1 }); setBase(saved); setStale(false) }}>
            <RotateCcw size={16} aria-hidden="true" /> Restore from schedule
          </button>
        </div>
        <label className="kids-field">
          <span>Class</span>
          <select value={row.id} onChange={(e) => onSelect(e.target.value)}>
            {choices.map((r) => (
              <option key={r.id} value={r.id}>{r.date} · {entryName(r)}{r.kind === 'special' ? ' (no class)' : ''}</option>
            ))}
          </select>
        </label>
        {stale && (
          <div className="kids-banner is-warn" role="alert">
            <span>This class changed in the schedule. Replace your poster edits with the saved values?</span>
            <button type="button" onClick={() => { setContent({ ...saved!, scale: content.scale }); setBase(saved); setStale(false) }}>Update poster</button>
          </div>
        )}
        {edited && <p className="kids-pill is-warn">Poster-only edits · the schedule is unchanged</p>}
        {content.kind === 'class' ? (
          <>
            <div className="kids-field-row">
              <label className="kids-field"><span>Teacher</span><input value={content.teacher} onChange={(e) => set({ teacher: e.target.value })} /></label>
              <label className="kids-field"><span>Assistant</span><input value={content.assistant} onChange={(e) => set({ assistant: e.target.value })} /></label>
            </div>
            <label className="kids-field">
              <span>Food</span>
              <input value={content.food} onChange={(e) => set({ food: e.target.value })} />
              {food && <small>{food.food === null ? 'No menu for this Sunday: choose food in the class editor.' : `${food.source === 'suggested' ? 'Suggested from the Fund menu' : 'Chosen for this Sunday'} · ${pesos(food.centavos)}`}</small>}
            </label>
            <div className="kids-field-row is-narrow-first">
              <label className="kids-field"><span>Lesson</span><input value={content.lesson} onChange={(e) => set({ lesson: e.target.value })} /></label>
              <label className="kids-field"><span>Date</span><input value={content.date} onChange={(e) => set({ date: e.target.value })} /></label>
            </div>
            <label className="kids-field"><span>Lesson title</span><textarea rows={3} value={content.title} onChange={(e) => set({ title: e.target.value })} /></label>
          </>
        ) : (
          <>
            <label className="kids-field"><span>Date</span><input value={content.date} onChange={(e) => set({ date: e.target.value })} /></label>
            <label className="kids-field"><span>Reason</span><input value={content.reason} onChange={(e) => set({ reason: e.target.value })} /></label>
          </>
        )}
        <label className="kids-field">
          <span>Text size · {Math.round(content.scale * 100)}%</span>
          <input type="range" min={0.85} max={1.15} step={0.05} value={content.scale} onChange={(e) => set({ scale: Number(e.target.value) })} />
        </label>
        {overflow && <p className="kids-needs kids-small">The text is tall for the poster. Reduce the text size or shorten the title.</p>}
        <p className="kids-muted kids-small">3000 × 3000 PNG · {fileName}</p>
      </div>
    </div>
  )
}
