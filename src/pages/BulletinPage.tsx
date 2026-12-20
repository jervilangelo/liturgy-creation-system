import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  Maximize2,
  Minus,
  PanelLeft,
  PanelRight,
  Plus,
  Printer,
  Redo2,
  RefreshCw,
  Undo2,
  BookOpenCheck,
  Columns2,
  PencilRuler,
} from 'lucide-react'
import { Header } from '../components/Header'
import { Toast } from '../components/Toast'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { Activity } from '../components/Skeleton'
import { ModuleLoading } from '../components/ModuleLoading'
import { MODULE_COPY, useModuleEntry } from '../components/moduleEntry'
import { compactQuery, useCompact } from '../bulletin/useCompact'
import { useSongLibrary } from '../hooks/useSongLibrary'
import { setNavigationGuard } from '../lib/router'
import { addDays, detectTemplate, isSunday, upcomingSunday } from '../utils/dateUtils'
import { Canvas } from '../bulletin/Canvas'
import { PageSvg } from '../bulletin/PageSvg'
import { Properties } from '../bulletin/Properties'
import { Sidebar } from '../bulletin/Sidebar'
import { TABS, type Tab } from '../bulletin/tabs'
import { loadedFonts, loadFonts, type Fonts } from '../bulletin/fonts'
import { approximate } from '../bulletin/layout'
import { contentPages, impose, readingSpreads } from '../bulletin/imposition'
import { pageNumbers, textOf, uid, type BulletinDoc, type Element, type TemplateId } from '../bulletin/model'
import { createBulletin, suggestTemplate, TEMPLATES } from '../bulletin/templates'
import { gather, type Gathered } from '../bulletin/fromLiturgy'
import { applyChanges, pendingChanges } from '../bulletin/bindings'
import { bulletinRepository, defaultsRepository, BulletinConflictError, type SavedBulletin } from '../bulletin/repository'
import { useDocument } from '../bulletin/useDocument'
import { validate, type Issue } from '../bulletin/validate'
import { exportPdf, fileName, type ExportMode } from '../bulletin/exportPdf'
import { extractRecurring } from '../bulletin/recurring'
import { DEFAULT_RECURRING } from '../bulletin/defaults'
import '../bulletin/bulletin.css'

type Status = 'loading' | 'saved' | 'unsaved' | 'saving' | 'failed' | 'conflict'
type View = 'edit' | 'booklet' | 'print'
const STATUS: Record<Status, string> = {
  loading: 'Loading…',
  saved: 'All changes saved',
  unsaved: 'Unsaved changes',
  saving: 'Saving…',
  failed: 'Save failed',
  conflict: 'Editing conflict',
}

function download(bytes: Uint8Array, name: string) {
  const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

export default function BulletinPage({ onSignOut }: { onSignOut: () => void }) {
  const library = useSongLibrary()
  const [date, setDate] = useState(() => upcomingSunday())
  const [templateId, setTemplateId] = useState<TemplateId>(() => suggestTemplate(detectTemplate(upcomingSunday())))
  const { doc, change, reset, undo, redo, canUndo, canRedo } = useDocument()
  const [fonts, setFonts] = useState<Fonts | null>(loadedFonts)
  const [fontError, setFontError] = useState(false)
  const [meta, setMeta] = useState<SavedBulletin | null>(null)
  const [gathered, setGathered] = useState<Gathered | null>(null)
  const [status, setStatus] = useState<Status>('loading')
  const [error, setError] = useState('')
  const [view, setView] = useState<View>('edit')
  const [pageIndex, setPageIndex] = useState(0)
  const [selected, setSelected] = useState<string | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('pages')
  // Below 1100px the tools and properties slide over the page instead of sitting beside it.
  const compact = useCompact()
  const [left, setLeft] = useState(() => !compactQuery.matches)
  const [right, setRight] = useState(() => !compactQuery.matches)
  const [zoom, setZoom] = useState<number | 'page' | 'width'>('page')
  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'error' }>()
  const [issues, setIssues] = useState<{ list: Issue[]; then: () => void } | null>(null)
  const [refresh, setRefresh] = useState<ReturnType<typeof pendingChanges> | null>(null)
  const [refreshPick, setRefreshPick] = useState<Set<string>>(new Set())
  const [exportMenu, setExportMenu] = useState(false)
  const [printOpen, setPrintOpen] = useState(false)
  const [busy, setBusy] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [confirm, setConfirm] = useState<{ title: string; message: string; label: string; run: () => void } | null>(null)
  const [previous, setPrevious] = useState<Awaited<ReturnType<typeof bulletinRepository.list>> | null>(null)
  const stage = useRef<HTMLDivElement>(null)
  const [stageSize, setStageSize] = useState({ w: 900, h: 700 })
  const [measured, setMeasured] = useState(false)
  const loaded = useRef<BulletinDoc | null>(null)
  const timer = useRef<number>(undefined)

  const notify = useCallback((message: string, isError = false) => {
    setToast({ message, tone: isError ? 'error' : 'success' })
    window.setTimeout(() => setToast(undefined), 4000)
  }, [])
  const measure = fonts?.measure ?? approximate
  const find = useCallback((t: string) => library.find(t), [library])

  useEffect(() => {
    if (!loadedFonts()) loadFonts().then(setFonts, () => setFontError(true))
  }, [])
  useEffect(() => {
    const el = stage.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => {
      setStageSize({ w: e.contentRect.width, h: e.contentRect.height })
      setMeasured(true)
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Load the saved bulletin for this Sunday and template, or start one from the liturgy.
  useEffect(() => {
    let live = true
    window.clearTimeout(timer.current)
    const begin = window.setTimeout(() => {
    setStatus('loading')
    setError('')
    setSelected(null)
    setEditing(null)
    setPageIndex(0)
    reset(null)
    setMeta(null)
    if (templateId === 'communion') {
      setStatus('saved')
      return
    }
    ;(async () => {
      try {
        const [saved, info] = await Promise.all([bulletinRepository.get(date, templateId), gather(date, find)])
        if (!live) return
        setGathered(info)
        if (saved) {
          loaded.current = saved.document
          reset(saved.document)
          setMeta(saved)
          setStatus('saved')
        } else {
          const fresh = createBulletin(templateId, info.content)
          const storage = await bulletinRepository.storage()
          if (!live) return
          loaded.current = null
          reset(fresh)
          setMeta({ id: null, serviceDate: date, templateId, document: fresh, source: info.source, version: 0, updatedAt: null, storage })
          setStatus('unsaved')
          if (info.notes.length) notify(info.notes[0], false)
        }
      } catch (e) {
        if (live) {
          setError((e as Error).message || 'Could not open the bulletin.')
          setStatus('failed')
        }
      }
    })()
    }, 0)
    return () => {
      live = false
      window.clearTimeout(begin)
    }
    // Library changes refresh titles only on Refresh from Liturgy, never by themselves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, templateId, reset, attempt])

  const save = useCallback(async () => {
    if (!doc || !meta || status === 'conflict') return
    setStatus('saving')
    try {
      const next = await bulletinRepository.save({ ...meta, document: doc })
      loaded.current = doc
      setMeta(next)
      setStatus('saved')
      if (next.storage === 'device' && meta.version === 0) notify('Saved on this device. Server storage for bulletins is not set up yet.', false)
    } catch (e) {
      if (e instanceof BulletinConflictError) {
        setStatus('conflict')
        notify(e.message, true)
      } else {
        setStatus('failed')
        notify((e as Error).message || 'Save failed. Retry.', true)
      }
    }
  }, [doc, meta, status, notify])

  // Autosave a moment after the last change; the status never claims "saved" before it is.
  useEffect(() => {
    if (!doc || !meta || doc === loaded.current || status === 'conflict' || status === 'loading') return
    setStatus('unsaved')
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => void save(), 2500)
    return () => window.clearTimeout(timer.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc])

  useEffect(() => {
    const dirty = status === 'unsaved' || status === 'saving' || status === 'failed'
    setNavigationGuard(dirty ? () => window.confirm('Leave the bulletin with unsaved changes?') : null)
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => {
      setNavigationGuard(null)
      window.removeEventListener('beforeunload', warn)
    }
  }, [status])

  const page = doc?.pages[Math.min(pageIndex, doc.pages.length - 1)]
  const numbers = useMemo(() => (doc ? pageNumbers(doc) : new Map<string, number>()), [doc])
  const where = useMemo(() => (doc ? contentPages(doc) : new Map<string, number>()), [doc])
  const element = page?.elements.find((e) => e.id === selected) ?? null
  const changes = useMemo(() => (doc && gathered ? pendingChanges(doc, gathered.content) : []), [doc, gathered])

  const setElement = useCallback(
    (next: Element, group?: string) => {
      if (!doc || !page) return
      change({ ...doc, pages: doc.pages.map((p) => (p.id === page.id ? { ...p, elements: p.elements.map((e) => (e.id === next.id ? next : e)) } : p)) }, group)
    },
    [doc, page, change],
  )
  const addElement = useCallback(
    (e: Element) => {
      if (!doc || !page) return
      change({ ...doc, pages: doc.pages.map((p) => (p.id === page.id ? { ...p, elements: [...p.elements, e] } : p)) })
      setSelected(e.id)
      setView('edit')
    },
    [doc, page, change],
  )
  const removeSelected = useCallback(() => {
    if (!doc || !page || !element || element.locked) return
    change({ ...doc, pages: doc.pages.map((p) => (p.id === page.id ? { ...p, elements: p.elements.filter((e) => e.id !== element.id) } : p)) })
    setSelected(null)
  }, [doc, page, element, change])
  const duplicate = useCallback(() => {
    if (!element) return
    addElement({ ...element, id: uid(), x: element.x + 12, y: element.y + 12, locked: false, recurring: false, bind: undefined } as Element)
  }, [element, addElement])
  const layer = (dir: 1 | -1) => {
    if (!doc || !page || !element) return
    const els = [...page.elements]
    const i = els.findIndex((e) => e.id === element.id)
    const j = i + dir
    if (j < 0 || j >= els.length) return
    ;[els[i], els[j]] = [els[j], els[i]]
    change({ ...doc, pages: doc.pages.map((p) => (p.id === page.id ? { ...p, elements: els } : p)) })
  }

  // Keyboard: undo/redo, copy/paste/duplicate, delete, nudge. Text fields keep their own shortcuts.
  const clipboard = useRef<Element | null>(null)
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target instanceof Element ? e.target : null
      if (t?.closest('input, textarea, select, [contenteditable="true"]')) return
      const mod = e.ctrlKey || e.metaKey
      const k = e.key.toLowerCase()
      if (mod && k === 'z') return e.preventDefault(), e.shiftKey ? redo() : undo()
      if (mod && k === 'y') return e.preventDefault(), redo()
      if (view !== 'edit' || !element) return
      if (mod && k === 'c') return (clipboard.current = element)
      if (mod && k === 'v' && clipboard.current) return e.preventDefault(), addElement({ ...clipboard.current, id: uid(), x: clipboard.current.x + 12, y: clipboard.current.y + 12, locked: false, recurring: false } as Element)
      if (mod && k === 'd') return e.preventDefault(), duplicate()
      if (k === 'delete' || k === 'backspace') return e.preventDefault(), removeSelected()
      if (k === 'enter' && element.type === 'text') return e.preventDefault(), setEditing(element.id)
      const step = e.shiftKey ? 10 : 1
      const nudge = { arrowleft: [-step, 0], arrowright: [step, 0], arrowup: [0, -step], arrowdown: [0, step] }[k]
      if (nudge && !element.locked) {
        e.preventDefault()
        setElement({ ...element, x: element.x + nudge[0], y: element.y + nudge[1] }, 'nudge:' + element.id)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [undo, redo, view, element, addElement, duplicate, removeSelected, setElement])

  const size = doc?.pageSize ?? { w: 841.875, h: 1190.25 }
  const z = zoom === 'page' ? Math.min((stageSize.w - 48) / size.w, (stageSize.h - 48) / size.h) : zoom === 'width' ? (stageSize.w - 48) / size.w : zoom
  const zoomBy = (f: number) => setZoom(Math.min(3, Math.max(0.15, z * f)))
  const step = (n: number) => setDate((d) => addDays(d, 7 * n))

  function guarded(run: () => void) {
    if (!doc) return
    const list = validate(doc, measure, !!fonts)
    if (!list.length) return run()
    setIssues({ list, then: run })
  }
  async function doExport(mode: ExportMode) {
    if (!doc) return
    setBusy(mode === 'reading' ? 'Preparing reading-order PDF…' : 'Preparing print-ready PDF…')
    try {
      download(await exportPdf(doc, mode), fileName(doc.serviceDate, mode))
      notify('PDF downloaded.')
    } catch (e) {
      notify((e as Error).message || 'Could not create the PDF.', true)
    } finally {
      setBusy('')
    }
  }
  async function doPrint(mode: ExportMode) {
    if (!doc) return
    setBusy('Preparing the print document…')
    try {
      const bytes = await exportPdf(doc, mode)
      const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }))
      const frame = document.createElement('iframe')
      frame.className = 'print-frame'
      frame.src = url
      frame.onload = () => {
        frame.contentWindow?.focus()
        frame.contentWindow?.print()
        setTimeout(() => {
          frame.remove()
          URL.revokeObjectURL(url)
        }, 60_000)
      }
      document.body.appendChild(frame)
    } catch (e) {
      notify((e as Error).message || 'Could not prepare printing.', true)
    } finally {
      setBusy('')
    }
  }

  const template = TEMPLATES.find((t) => t.id === templateId)!
  const suggested = suggestTemplate(gathered?.liturgyTemplate ?? detectTemplate(date))
  const songTitle = (() => {
    const t = page?.elements.find((e) => e.type === 'text' && e.bind?.key.startsWith('title:'))
    return t && t.type === 'text' ? textOf(t) : ''
  })()

  // The editor stays hidden until the document, its fonts and the measured canvas are ready, so
  // the page never appears blank, mis-sized or set in a fallback font.
  const entry = useModuleEntry(
    templateId === 'communion' || (doc && page && fonts && measured)
      ? 'ready'
      : (status === 'failed' && !doc) || (fontError && !fonts)
        ? 'failed'
        : 'loading',
  )
  const opening = !doc
    ? fonts
      ? 'Loading service information.'
      : MODULE_COPY.bulletin.detail
    : !fonts
      ? 'Loading fonts.'
      : 'Finalizing your workspace.'

  return (
    <div className="workspace bulletin-module min-h-dvh" data-module={entry.attr}>
      <Header module="bulletin" onSignOut={onSignOut} />
      <ModuleLoading
        state={entry.state}
        title={MODULE_COPY.bulletin.title}
        detail={opening}
        error={fontError && !fonts ? 'The bulletin fonts could not be loaded. Check your connection and try again.' : error || undefined}
        onRetry={() => {
          if (fontError && !fonts) {
            setFontError(false)
            loadFonts().then(setFonts, () => setFontError(true))
          }
          if (status === 'failed') setAttempt((n) => n + 1)
        }}
      />
      <div className="bulletin-toolbar" role="toolbar" aria-label="Bulletin">
        <div className="tb-main">
        <div className="tb-group">
          <button type="button" aria-label="Previous Sunday" onClick={() => step(-1)}>
            <ChevronLeft size={17} />
          </button>
          <input
            type="date"
            value={date}
            step={7}
            aria-label="Service date"
            onChange={(e) => (isSunday(e.target.value) ? setDate(e.target.value) : notify('Choose a Sunday.', true))}
          />
          <button type="button" aria-label="Next Sunday" onClick={() => step(1)}>
            <ChevronRight size={17} />
          </button>
        </div>
        <div className="tb-group" role="radiogroup" aria-label="Template">
          {TEMPLATES.map((t) => (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={templateId === t.id}
              disabled={!t.available}
              title={t.available ? t.note + (t.id === suggested ? ' · Suggested for this Sunday' : '') : t.note}
              onClick={() => setTemplateId(t.id)}
              className="tb-template"
            >
              {t.name}
              {!t.available && <span className="soon">Coming soon</span>}
              {t.available && t.id === suggested && <span className="suggested" aria-label="Suggested" />}
            </button>
          ))}
        </div>
        <div className="tb-group">
          <button type="button" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!canUndo} onClick={undo}>
            <Undo2 size={16} />
          </button>
          <button type="button" aria-label="Redo" title="Redo (Ctrl+Shift+Z)" disabled={!canRedo} onClick={redo}>
            <Redo2 size={16} />
          </button>
        </div>
        <div className="tb-group">
          <button type="button" aria-label="Zoom out" onClick={() => zoomBy(1 / 1.2)}>
            <Minus size={16} />
          </button>
          <span className="tb-zoom">{Math.round(z * 100)}%</span>
          <button type="button" aria-label="Zoom in" onClick={() => zoomBy(1.2)}>
            <Plus size={16} />
          </button>
          <button type="button" aria-pressed={zoom === 'page'} onClick={() => setZoom('page')} title="Fit to page">
            <Maximize2 size={15} /> Page
          </button>
          <button type="button" aria-pressed={zoom === 'width'} onClick={() => setZoom('width')} title="Fit to width">
            <Columns2 size={15} /> Width
          </button>
        </div>
        <div className="tb-group">
          <button
            type="button"
            disabled={!doc || !gathered}
            onClick={async () => {
              if (!doc) return
              const info = await gather(date, find)
              setGathered(info)
              const list = pendingChanges(doc, info.content)
              if (!list.length) return notify('Everything already matches Liturgy Planning.')
              setRefreshPick(new Set(list.filter((c) => !c.overridden).map((c) => c.element.id)))
              setRefresh(list)
            }}
            title="Refresh from Liturgy"
          >
            <RefreshCw size={15} /> Refresh{changes.length > 0 && <span className="tb-badge" aria-label={`${changes.length} updates from Liturgy Planning`}>{changes.length}</span>}
          </button>
        </div>
        <div className="tb-group" role="radiogroup" aria-label="View">
          {(
            [
              ['edit', 'Edit', PencilRuler],
              ['booklet', 'Preview', Eye],
              ['print', 'Print layout', BookOpenCheck],
            ] as const
          ).map(([v, label, Icon]) => (
            <button key={v} type="button" role="radio" aria-checked={view === v} onClick={() => setView(v)}>
              <Icon size={15} /> {label}
            </button>
          ))}
        </div>
        </div>
        <div className="tb-end">
          <span className={'tb-status is-' + status} role="status">
            {status === 'saving' && <Activity />}
            {STATUS[status]}
            {meta?.storage === 'device' && status === 'saved' && ' on this device'}
          </span>
          <button type="button" className="tb-btn" disabled={!doc || status === 'saving' || status === 'conflict'} onClick={() => void save()}>
            Save
          </button>
          <div className="tb-menu">
            <button type="button" className="tb-btn is-primary" disabled={!doc || !!busy} onClick={() => setExportMenu((o) => !o)} aria-expanded={exportMenu}>
              <Download size={15} aria-hidden="true" /> <span className="tb-long">Download </span>PDF
            </button>
            {exportMenu && (
              <div className="tb-popover" role="menu">
                <button role="menuitem" type="button" onClick={() => (setExportMenu(false), guarded(() => void doExport('booklet')))}>
                  <strong>Print-ready booklet</strong>
                  <small>{doc?.imposition === 'two-up' ? 'One sheet, two copies' : 'Imposed sheets, as printed and folded'}</small>
                </button>
                <button role="menuitem" type="button" onClick={() => (setExportMenu(false), guarded(() => void doExport('reading')))}>
                  <strong>Reading order</strong>
                  <small>One page at a time, for phones and email</small>
                </button>
              </div>
            )}
          </div>
          <button type="button" className="tb-btn" disabled={!doc || !!busy} onClick={() => setPrintOpen(true)} aria-label="Print">
            <Printer size={15} aria-hidden="true" /> <span className="tb-long">Print</span>
          </button>
        </div>
      </div>

      {busy && (
        <p className="bulletin-busy" role="status">
          <Activity /> {busy}
        </p>
      )}
      {fontError && (
        <p className="bulletin-error" role="alert">
          The bulletin fonts could not load. Editing shows approximate text until they do; export is blocked.{' '}
          <button type="button" onClick={() => (setFontError(false), loadFonts().then(setFonts, () => setFontError(true)))}>
            Retry
          </button>
        </p>
      )}
      {meta?.storage === 'device' && (
        <p className="bulletin-note" role="note">
          Bulletins are saved on this device until the bulletin tables are added to the database.
        </p>
      )}

      <div className={'bulletin-workspace' + (left ? '' : ' no-left') + (right && view === 'edit' ? '' : ' no-right')}>
        {compact && (left || (right && view === 'edit')) && (
          <button type="button" className="panel-scrim" aria-label="Close panels" tabIndex={-1} onClick={() => (setLeft(false), setRight(false))} />
        )}
        {left && doc && (
          <aside className="bulletin-side" aria-label="Tools">
            <nav className="side-tabs" aria-label="Tool panels">
              {TABS.map(([id, label, Icon]) => (
                <button key={id} type="button" aria-pressed={tab === id} title={label} onClick={() => setTab(id)}>
                  <Icon size={17} aria-hidden="true" />
                  <span>{label}</span>
                </button>
              ))}
            </nav>
            <Sidebar
              tab={tab}
              doc={doc}
              pageIndex={Math.min(pageIndex, doc.pages.length - 1)}
              setPageIndex={(i) => (setPageIndex(i), setSelected(null), setView('edit'), compact && setLeft(false))}
              numbers={numbers}
              where={where}
              measure={measure}
              selected={selected}
              setSelected={setSelected}
              content={gathered?.content ?? null}
              onDoc={change}
              addElement={addElement}
              notify={notify}
              onReset={() =>
                setConfirm({
                  title: 'Reset to the original template?',
                  message: 'Every change on every page is replaced by the template filled from Liturgy Planning. Undo brings your version back.',
                  label: 'Reset bulletin',
                  run: () => gathered && change(createBulletin(templateId, gathered.content)),
                })
              }
              onPrevious={async () => setPrevious(await bulletinRepository.list().catch(() => []))}
              onSaveDefaults={() =>
                setConfirm({
                  title: 'Save as defaults for future bulletins?',
                  message: 'New bulletins will start with this cover quotation, announcements, giving, newcomer and contact text. Saved bulletins do not change.',
                  label: 'Save defaults',
                  run: async () => {
                    try {
                      await defaultsRepository.set(extractRecurring(doc, gathered?.content.recurring ?? DEFAULT_RECURRING))
                      notify('Defaults saved for future bulletins.')
                    } catch (e) {
                      notify((e as Error).message || 'Could not save the defaults.', true)
                    }
                  },
                })
              }
            />
          </aside>
        )}

        <main className="bulletin-stage" ref={stage}>
          <div className="stage-tools">
            <button type="button" aria-pressed={left} aria-label={left ? 'Hide tools' : 'Show tools'} title="Tools" onClick={() => setLeft(!left)}>
              <PanelLeft size={16} />
            </button>
            {view === 'edit' && (
              <button type="button" aria-pressed={right} aria-label={right ? 'Hide properties' : 'Show properties'} title="Properties" onClick={() => setRight(!right)}>
                <PanelRight size={16} />
              </button>
            )}
          </div>
          {templateId === 'communion' ? (
            <div className="bulletin-empty">
              <h2>Communion Sunday bulletin</h2>
              <p>This template is not available yet. Choose Ordinary Sunday or CPP Sunday for now.</p>
            </div>
          ) : status === 'failed' && !doc ? (
            <div className="bulletin-empty" role="alert">
              <h2>Could not open the bulletin</h2>
              <p>{error}</p>
              <button type="button" className="tb-btn" onClick={() => setAttempt((n) => n + 1)}>
                Retry
              </button>
            </div>
          ) : !doc || !page ? (
            <div className="stage-skeleton skeleton" role="status" style={{ width: size.w * z, height: size.h * z }}>
              <span className="sr-only">Preparing the bulletin…</span>
            </div>
          ) : view === 'edit' ? (
            <div className="stage-scroll">
              <Canvas
                page={page}
                size={size}
                number={numbers.get(page.id)}
                measure={measure}
                where={where}
                zoom={z}
                selected={selected}
                editing={editing}
                setSelected={setSelected}
                setEditing={setEditing}
                onElement={setElement}
              />
            </div>
          ) : (
            <div className="stage-scroll spreads">
              {(view === 'booklet' ? readingSpreads(doc) : impose(doc)).map((s, i) => (
                <figure key={i} className={'spread' + (view === 'print' ? ' is-sheet' : '')}>
                  <div className="spread-pages" style={{ width: size.w * 2 * Math.min(z, (stageSize.w - 64) / (size.w * 2)) }}>
                    {[s.left, s.right].map((p, k) =>
                      p ? (
                        <PageSvg key={k} page={p} size={size} number={numbers.get(p.id)} measure={measure} where={where} />
                      ) : (
                        <div key={k} className={'spread-blank' + (view === 'booklet' ? ' is-hidden' : '')} />
                      ),
                    )}
                  </div>
                  <figcaption>
                    {view === 'print'
                      ? `Sheet ${Math.floor(i / 2) + 1}, side ${i % 2 ? 'B' : 'A'} · PDF page ${i + 1}`
                      : s.left && s.right
                        ? `Pages ${numbers.get(s.left.id) ?? ''}–${numbers.get(s.right.id) ?? ''}`
                        : (s.left ?? s.right)!.name}
                  </figcaption>
                </figure>
              ))}
            </div>
          )}
        </main>

        {right && view === 'edit' && doc && (
          <aside className="bulletin-props" aria-label="Properties">
            {element ? (
              <Properties
                element={element}
                songTitle={songTitle}
                lyricsUrl={songTitle ? library.find(songTitle)?.lyricsUrl : null}
                onChange={setElement}
                onDelete={removeSelected}
                onDuplicate={duplicate}
                onLayer={layer}
                notify={notify}
              />
            ) : (
              <div className="props">
                <header>
                  <h2>{page?.name}</h2>
                </header>
                <p className="prop-note">Select anything on the page to change it. Double-click text to type. Arrow keys nudge; Shift moves further.</p>
                {template && <p className="prop-note">{template.note}.</p>}
                {gathered?.notes.map((n) => (
                  <p key={n} className="prop-note">
                    {n}
                  </p>
                ))}
              </div>
            )}
          </aside>
        )}
      </div>

      {issues && (
        <ConfirmDialog
          open
          title={issues.list.some((i) => i.severity === 'error') ? 'Check the bulletin before exporting' : 'A few things to check'}
          message={`${issues.list.filter((i) => i.severity === 'error').length} to fix, ${issues.list.filter((i) => i.severity === 'warning').length} to review.`}
          confirmLabel={issues.list.some((i) => i.severity === 'error') ? 'Export anyway' : 'Continue'}
          onCancel={() => setIssues(null)}
          onConfirm={() => {
            const then = issues.then
            setIssues(null)
            if (!fonts) return notify('The fonts must load before exporting.', true)
            then()
          }}
        >
          <ul className="issue-list">
            {issues.list.map((i, k) => (
              <li key={k} className={'is-' + i.severity}>
                <span>{i.message}</span>
                {i.pageId && (
                  <button
                    type="button"
                    onClick={() => {
                      setIssues(null)
                      setView('edit')
                      setPageIndex(doc!.pages.findIndex((p) => p.id === i.pageId))
                      setSelected(i.elementId ?? null)
                    }}
                  >
                    Show
                  </button>
                )}
              </li>
            ))}
          </ul>
        </ConfirmDialog>
      )}

      {refresh && (
        <ConfirmDialog
          open
          title="Updates from Liturgy Planning"
          message="Checked fields take the new value. Fields edited in the bulletin stay as they are unless you check them."
          confirmLabel="Apply"
          onCancel={() => setRefresh(null)}
          onConfirm={() => {
            if (doc && gathered) change(applyChanges(doc, gathered.content, refreshPick))
            setRefresh(null)
          }}
        >
          <ul className="issue-list">
            {refresh.map((c) => (
              <li key={c.element.id}>
                <label>
                  <input
                    type="checkbox"
                    checked={refreshPick.has(c.element.id)}
                    onChange={(e) => {
                      const next = new Set(refreshPick)
                      if (e.target.checked) next.add(c.element.id)
                      else next.delete(c.element.id)
                      setRefreshPick(next)
                    }}
                  />
                  <span>
                    <strong>{c.label}</strong>
                    {c.overridden && <em> · edited here</em>}
                    <small>
                      {c.current.slice(0, 60) || 'Empty'} → {c.next.slice(0, 60) || 'Empty'}
                    </small>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </ConfirmDialog>
      )}

      {printOpen && (
        <ConfirmDialog
          open
          title="Print the bulletin"
          message={
            doc?.imposition === 'two-up'
              ? 'Prints one sheet with two copies of the insert; cut along the centre line.'
              : 'Prints the imposed booklet: fold the stacked sheets in half to read in order.'
          }
          confirmLabel="Open print dialog"
          onCancel={() => setPrintOpen(false)}
          onConfirm={() => {
            setPrintOpen(false)
            guarded(() => void doPrint('booklet'))
          }}
        >
          <ul className="print-tips">
            <li>The document is A2 landscape, as designed in Canva. On smaller paper choose “Fit to page” in the print dialog; for the original size choose “Actual size”.</li>
            <li>Duplex: print on both sides and flip on the short edge for these landscape sheets. The browser cannot set this; choose it in the print dialog.</li>
            <li>Only the bulletin prints: no app interface, guides or selection marks.</li>
          </ul>
        </ConfirmDialog>
      )}

      {confirm && (
        <ConfirmDialog
          open
          title={confirm.title}
          message={confirm.message}
          confirmLabel={confirm.label}
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            const run = confirm.run
            setConfirm(null)
            run()
          }}
        />
      )}

      {previous && (
        <ConfirmDialog open title="Start from a previous bulletin" message="Copies its layout and custom content, then fills linked fields from this Sunday’s liturgy. Check lyrics, Scripture and assignments that carried over." confirmLabel="Close" onCancel={() => setPrevious(null)} onConfirm={() => setPrevious(null)}>
          <ul className="issue-list">
            {previous.filter((p) => p.templateId === templateId && p.serviceDate !== date).length ? (
              previous
                .filter((p) => p.templateId === templateId && p.serviceDate !== date)
                .map((p) => (
                  <li key={p.serviceDate + p.storage}>
                    <span>{p.serviceDate}</span>
                    <button
                      type="button"
                      onClick={async () => {
                        setPrevious(null)
                        const from = await bulletinRepository.get(p.serviceDate, p.templateId)
                        if (!from || !gathered) return
                        const copied: BulletinDoc = { ...from.document, serviceDate: date }
                        const list = pendingChanges(copied, gathered.content)
                        // Everything linked follows this Sunday's liturgy; edits from the old bulletin are listed to review.
                        change(applyChanges(copied, gathered.content, new Set(list.map((c) => c.element.id))))
                        notify(`Copied from ${p.serviceDate}. Review lyrics, Scripture and anything edited by hand.`)
                      }}
                    >
                      Use
                    </button>
                  </li>
                ))
            ) : (
              <li>No other saved {template.name} bulletins yet.</li>
            )}
          </ul>
        </ConfirmDialog>
      )}
      <Toast message={toast?.message ?? null} tone={toast?.tone} />
    </div>
  )
}
