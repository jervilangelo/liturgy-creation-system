import { lazy, Suspense, useCallback, useEffect, useRef, useState, memo } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, ChevronsDown, ChevronsUp, Download, FileDown, Info, LibraryBig, Maximize2, MessagesSquare, Minimize2, Moon, NotebookPen, PanelBottom, PanelTop, PenLine, Presentation, Search, SlidersHorizontal, Sun, Wrench, X } from 'lucide-react'
import { ESV_COPYRIGHT, type Passage } from '../../shared/scripture'
import { fetchPassage } from '../services/scripture'
import { editions, isEdition, referenceKey, type Edition } from '../../shared/editions'
import { preference, remember, reportView } from '../services/edition'
import { editStudy, clearStudies, hasUnsavedStudies, visitReference, useStudies } from '../services/studies'
import { annotationKey, clearAllAnnotations, hasUnsavedAnnotations, useAnnotations } from '../services/annotations'
import { setPrefs, usePrefs, WIDTHS } from '../services/readingPrefs'
import { Header } from '../components/Header'
import { ModuleLoading } from '../components/ModuleLoading'
import { MODULE_COPY, useModuleEntry } from '../components/moduleEntry'
import { primaryButton, secondaryButton } from '../components/ActionButtons'
import { AnnotatedPassage, type AnnSettings } from '../components/study/AnnotatedPassage'
import { AnnotationToolbar } from '../components/study/AnnotationToolbar'
import { BookPicker } from '../components/study/BookPicker'
import { ReadingPrefs } from '../components/study/ReadingPrefs'
import { adjacent } from '../utils/bible'
import { readReference } from '../utils/studyNavigation'
import { useWide } from '../hooks/useWide'
import { exportLegacyStudies, hasLegacyStudies } from '../services/legacyStudies'
import '../components/study/study.css'
import { Bar, Skeleton, TextLines } from '../components/Skeleton'
import type { Panel as CommentarySelection } from '../components/study/Commentary'

// Everything beyond the passage loads only when it is first opened.
const CommentaryPanel = lazy(() => import('../components/study/Commentary'))
const StudyExport = lazy(() => import('../components/study/StudyExport'))
const PreviousMinutes = lazy(() => import('../components/study/PreviousMinutes').then((m) => ({ default: m.PreviousMinutes })))

type Side = 'commentary' | 'review' | 'notes' | null
const LAST = 'study-last'
const TEMP = 'Annotations are temporary. Download your study before refreshing or leaving.'
const PRESENT = 'study-present-view'
/** How Presentation Mode looks (remembered on this device; never any annotation). */
interface Present { zoom: number; look: 'light' | 'dark'; bar: 'top' | 'bottom' }
function readPresent(): Present {
  const dark = document.documentElement.dataset.theme === 'dark'
  try {
    const p = JSON.parse(localStorage.getItem(PRESENT) ?? '{}')
    return { zoom: p.zoom >= 0.8 && p.zoom <= 2.4 ? p.zoom : 1.4, look: p.look === 'light' || p.look === 'dark' ? p.look : dark ? 'dark' : 'light', bar: p.bar === 'bottom' ? 'bottom' : 'top' }
  } catch {
    return { zoom: 1.4, look: dark ? 'dark' : 'light', bar: 'top' }
  }
}
const START: AnnSettings = { tool: 'pen', color: '#e5484d', highlight: '#ffd60a', thickness: 1, opacity: 1, eraser: 12, fontSize: 16, smooth: 0.6 }

function initialLocation(): { ref: string; edition: Edition; context: string | null } {
  const q = new URLSearchParams(location.search)
  let last: { ref?: string; edition?: string } = {}
  try {
    last = JSON.parse(localStorage.getItem(LAST) ?? '{}')
  } catch {
    /* none */
  }
  const version = q.get('version')
  return {
    ref: q.get('passage') || last.ref || 'John 1',
    edition: version && isEdition(version) ? version : last.edition && isEdition(last.edition) && !q.get('passage') ? last.edition : preference(),
    context: q.get('context'),
  }
}

/** The title already names the passage; a first line that only repeats it is dropped. */
const withoutReferenceLine = (text: string, canonical: string) => text.replace(/^\s*([^\n]*)\n/, (line, first: string) => (first.trim().toLowerCase() === canonical.trim().toLowerCase() ? '' : line))

const Reading = memo(function Reading({ passage, pageKey, settings, tools, zoom, presenting, selected, onSelect }: {
  passage: Passage
  pageKey: string
  settings: AnnSettings
  /** Annotation tools are active (otherwise the passage only reads). */
  tools: boolean
  zoom: number
  presenting: boolean
  selected: string | null
  onSelect: (id: string | null) => void
}) {
  const prefs = usePrefs()
  const { items } = useAnnotations(pageKey)
  const edition = passage.edition ?? 'ESV'
  useEffect(() => {
    const token = passage.fumsToken
    if (!token) return
    const frame = requestAnimationFrame(() => reportView(token))
    return () => cancelAnimationFrame(frame)
  }, [passage])
  const prev = adjacent(passage.canonical, -1)
  const next = adjacent(passage.canonical, 1)
  const text = withoutReferenceLine(passage.text, passage.canonical)
  return (
    <article className="sr-reading" onCopy={(e) => edition !== 'ESV' && e.preventDefault()} style={presenting ? undefined : { maxWidth: WIDTHS[prefs.width] }}>
      <header className="sr-title" style={presenting ? { maxWidth: WIDTHS[prefs.width] * zoom, margin: '0 auto 20px' } : undefined}>
        <h1>{passage.canonical}</h1>
        <p>{editions[edition].name}</p>
      </header>
      {passage.limited && <p role="alert" className="sr-notice">The provider may have shortened this selection. Try a smaller range.</p>}
      {(tools || items.length > 0) && !presenting && <p className="sr-temp"><Info size={14} aria-hidden="true" /> {TEMP}</p>}
      <div className="sr-prose">
        <AnnotatedPassage pageKey={pageKey} text={text} canonical={passage.canonical} settings={settings} readOnly={!tools} zoom={presenting ? zoom : 1}
          live={{ size: prefs.size, leading: prefs.leading, verses: prefs.verses, headings: prefs.headings, maxWidth: WIDTHS[prefs.width] }}
          selected={selected} onSelect={onSelect} />
      </div>
      <nav className="sr-pager" aria-label="Chapters">
        {prev ? <a href={'?passage=' + encodeURIComponent(prev)} data-go={prev}><ChevronLeft size={15} aria-hidden="true" />{prev}</a> : <span />}
        {next ? <a href={'?passage=' + encodeURIComponent(next)} data-go={next}>{next}<ChevronRight size={15} aria-hidden="true" /></a> : <span />}
      </nav>
      <p className="sr-attribution">
        {edition !== 'ESV' ? <>{passage.copyright} · <a href="https://www.api.bible/">API.Bible</a></> : <>{ESV_COPYRIGHT} <a target="_blank" rel="noopener noreferrer" href="https://www.esv.org/">ESV.org</a></>}
      </p>
    </article>
  )
})

/** A small menu anchored to a toolbar button; closes on outside click and Escape. */
function useMenu() {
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
  return { open, setOpen, ref }
}

/** Presentation layout: width, spacing, verses, headings and where the controls sit. */
function PresentMenu({ present, change }: { present: Present; change: (p: Partial<Present>) => void }) {
  const menu = useMenu()
  const prefs = usePrefs()
  return (
    <div ref={menu.ref} className="sr-pop-anchor">
      <button type="button" className="sr-icon" aria-label="Presentation layout" title="Layout" aria-expanded={menu.open} onClick={() => menu.setOpen((o) => !o)}><SlidersHorizontal size={17} /></button>
      {menu.open && (
        <div className="sr-menu sp-more" role="dialog" aria-label="Presentation layout">
          <label>Width
            <div className="sr-seg sr-seg-small" role="radiogroup" aria-label="Width">
              {(['narrow', 'medium', 'wide'] as const).map((w) => <button key={w} type="button" role="radio" aria-checked={prefs.width === w} onClick={() => setPrefs({ width: w })}>{w[0].toUpperCase() + w.slice(1)}</button>)}
            </div>
          </label>
          <label>Line spacing
            <div className="sr-seg sr-seg-small" role="radiogroup" aria-label="Line spacing">
              {([['Tight', 1.55], ['Normal', 1.75], ['Loose', 2]] as const).map(([t, v]) => <button key={t} type="button" role="radio" aria-checked={prefs.leading === v} onClick={() => setPrefs({ leading: v })}>{t}</button>)}
            </div>
          </label>
          <label className="sp-check"><input type="checkbox" checked={prefs.verses} onChange={(e) => setPrefs({ verses: e.target.checked })} /> Verse numbers</label>
          <label className="sp-check"><input type="checkbox" checked={prefs.headings} onChange={(e) => setPrefs({ headings: e.target.checked })} /> Section headings</label>
          <label>Controls
            <div className="sr-seg sr-seg-small" role="radiogroup" aria-label="Controls position">
              <button type="button" role="radio" aria-checked={present.bar === 'top'} onClick={() => change({ bar: 'top' })}><PanelTop size={14} aria-hidden="true" /> Top</button>
              <button type="button" role="radio" aria-checked={present.bar === 'bottom'} onClick={() => change({ bar: 'bottom' })}><PanelBottom size={14} aria-hidden="true" /> Bottom</button>
            </div>
          </label>
          <p className="sr-muted">Once a passage has annotations its layout is held so marks stay on their words; size still scales.</p>
        </div>
      )}
    </div>
  )
}

function Workspace({ onReady }: { onReady: () => void }) {
  const [start] = useState(initialLocation)
  const [ref, setRef] = useState(start.ref)
  const [edition, setEdition] = useState<Edition>(start.edition)
  const [attempt, retry] = useState(0)
  // Results are kept with the request they answer, so a stale passage or error is never shown.
  const request = ref + '|' + edition + '|' + attempt
  const [result, setResult] = useState<{ key: string; passage?: Passage; error?: string }>()
  const passage = result?.key === request ? result.passage : undefined
  const error = result?.key === request ? result.error ?? '' : ''
  const [side, setSide] = useState<Side>(null)
  const [annotating, setAnnotating] = useState(false)
  const [focus, setFocus] = useState(false)
  const [presenting, setPresenting] = useState(false)
  const [present, setPresent] = useState(readPresent)
  const [collapsed, setCollapsed] = useState(false)
  const [settings, setSettings] = useState<AnnSettings>(START)
  const [selected, setSelected] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const [search, setSearch] = useState('')
  const [searchError, setSearchError] = useState('')
  const [commentary, setCommentary] = useState<CommentarySelection>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('study-commentary') || '{}')
      return { source: saved.source === 'spurgeon' ? 'spurgeon' : 'henry', size: saved.size >= 14 && saved.size <= 26 ? Number(saved.size) : 17 }
    } catch {
      return { source: 'henry', size: 17 }
    }
  })
  const [legacy, setLegacy] = useState(false)
  const push = useRef(false)
  const wide = useWide()
  const tools = useMenu()
  const { items, current } = useStudies()
  const opened = !!passage || !!error
  useEffect(() => {
    if (opened) onReady()
  }, [opened, onReady])
  useEffect(() => {
    void hasLegacyStudies().then(setLegacy)
  }, [])
  useEffect(() => {
    try {
      localStorage.setItem('study-commentary', JSON.stringify({ source: commentary.source, size: commentary.size }))
    } catch {
      /* this visit only */
    }
  }, [commentary.source, commentary.size])

  const go = useCallback((next: string, record = true) => {
    push.current = record
    setSearchError('')
    setSelected(null)
    setRef(next)
    retry((n) => n + 1)
  }, [])

  // One request per navigation; a slower earlier answer never replaces a later one.
  useEffect(() => {
    let live = true
    const key = ref + '|' + edition + '|' + attempt
    fetchPassage(ref, edition)
      .then((p) => {
        if (!live) return
        setResult({ key, passage: p })
        visitReference(p.canonical)
        const url = location.pathname + '?passage=' + encodeURIComponent(p.canonical) + (edition !== 'ESV' ? '&version=' + edition : '')
        if (push.current && url !== location.pathname + location.search) window.history.pushState({ study: true }, '', url)
        else window.history.replaceState({ study: true }, '', url)
        push.current = false
        try {
          localStorage.setItem(LAST, JSON.stringify({ ref: p.canonical, edition }))
        } catch {
          /* optional */
        }
      })
      .catch((e: Error) => live && setResult({ key, error: e.message || 'Could not open this passage.' }))
    return () => {
      live = false
    }
  }, [ref, attempt, edition])

  // Back and Forward move between passages.
  useEffect(() => {
    const pop = () => {
      if (!location.pathname.endsWith('/study-area')) return
      const q = new URLSearchParams(location.search)
      const p = q.get('passage')
      const v = q.get('version')
      if (v && isEdition(v)) setEdition(v)
      else if (!v) setEdition('ESV')
      if (p) go(p, false)
    }
    window.addEventListener('popstate', pop)
    return () => window.removeEventListener('popstate', pop)
  }, [go])

  // Focus mode hides the workspace chrome; Escape leaves it.
  useEffect(() => {
    document.documentElement.classList.toggle('study-focus', focus)
    if (!focus) return
    const key = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('dialog[open]') && setFocus(false)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('keydown', key)
      document.documentElement.classList.remove('study-focus')
    }
  }, [focus])
  // Presentation Mode: fullscreen where the browser allows it, otherwise a full-window view.
  const fullscreen = useRef(false)
  const shell = useRef<HTMLElement>(null)
  const dock = useRef<HTMLDivElement>(null)
  // The passage starts below (or ends above) the floating controls, whatever their height.
  useEffect(() => {
    const el = dock.current
    if (!presenting || !el) return
    const ro = new ResizeObserver(() => shell.current?.style.setProperty('--sp-dock', el.offsetHeight + 'px'))
    ro.observe(el)
    return () => ro.disconnect()
  }, [presenting, collapsed])
  const enterPresent = () => {
    setFocus(false)
    setPresenting(true)
    setCollapsed(false)
    const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void }
    try {
      if (document.fullscreenEnabled && el.requestFullscreen) el.requestFullscreen().then(() => (fullscreen.current = true), () => {})
      else el.webkitRequestFullscreen?.()
    } catch {
      /* the full-window view still works */
    }
  }
  const exitPresent = useCallback(() => {
    setPresenting(false)
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
  }, [])
  useEffect(() => {
    document.documentElement.classList.toggle('study-present', presenting)
    if (!presenting) return
    const change = () => {
      if (!document.fullscreenElement && fullscreen.current) {
        fullscreen.current = false
        setPresenting(false)
      }
    }
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.fullscreenElement || document.querySelector('dialog[open]') || (e.target as HTMLElement).closest('input,textarea,select')) return
      setPresenting(false)
    }
    document.addEventListener('fullscreenchange', change)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('fullscreenchange', change)
      document.removeEventListener('keydown', key)
      document.documentElement.classList.remove('study-present')
    }
  }, [presenting])
  useEffect(() => {
    try {
      localStorage.setItem(PRESENT, JSON.stringify(present))
    } catch {
      /* this visit only */
    }
  }, [present])
  const download = () => {
    exitPresent()
    setExporting(true)
  }
  useEffect(() => {
    const open = () => setExporting(true)
    window.addEventListener('study:export', open)
    return () => window.removeEventListener('study:export', open)
  }, [])

  const reference = passage?.canonical ?? ref
  const active = items.find((s) => s.id === current)
  const study = active && passage && referenceKey(active.reference) === referenceKey(passage.canonical) ? active : undefined
  const pageKey = annotationKey(reference, edition)
  const zoomBy = (d: number) => setPresent((p) => ({ ...p, zoom: Math.round(Math.min(2.4, Math.max(0.8, p.zoom + d)) * 10) / 10 }))
  const translation = (
    <label className="sr-chip sr-version">
      <span className="sr-version-long">{editions[edition].name}</span>
      <span className="sr-version-short">{edition}</span>
      <ChevronDown size={14} aria-hidden="true" />
      <select aria-label="Bible translation" value={edition} onChange={(e) => { const v = e.target.value as Edition; remember(v); push.current = true; setSelected(null); setEdition(v) }}>
        {Object.entries(editions).map(([key, item]) => <option key={key} value={key}>{item.name} ({key})</option>)}
      </select>
    </label>
  )
  const toolbar = passage && study && (
    <AnnotationToolbar pageKey={pageKey} settings={settings} onChange={setSettings} selected={selected} onSelect={setSelected}
      onDownload={download} onPresent={enterPresent} presenting={presenting} canDownload={!!study} />
  )
  const toggle = (s: Exclude<Side, null>) => setSide((cur) => (cur === s ? null : s))
  const prev = adjacent(reference, -1)
  const next = adjacent(reference, 1)

  return (
    <>
      {exporting && study && (
        <Suspense fallback={<p role="status" className="sr-muted sr-pad">Preparing your study…</p>}>
          <StudyExport edition={edition} selection={{ source: commentary.source, ref: commentary.independent ?? reference }} study={study} passage={passage} pageKey={pageKey}
            text={passage ? withoutReferenceLine(passage.text, passage.canonical) : ''} close={() => setExporting(false)} />
        </Suspense>
      )}
      <main ref={shell} hidden={exporting && !!study} className={'sr-shell print:hidden' + (focus ? ' is-focus' : '') + (presenting ? ' is-present' : '')}
        data-look={presenting ? present.look : undefined} data-bar={presenting ? present.bar : undefined}>
        <div className="sr-toolbar" role="toolbar" aria-label="Bible reader">
          <div className="sr-toolbar-main">
            <BookPicker reference={reference} go={(r) => go(r)} />
            {translation}
            {!focus && (
              <form className="sr-search" role="search" onSubmit={(e) => {
                e.preventDefault()
                const r = readReference(search)
                if ('error' in r) return setSearchError(r.error)
                setSearch('')
                go(r.ref)
              }}>
                <Search size={15} aria-hidden="true" />
                <input type="search" value={search} placeholder="Go to a passage, e.g. Rom 8:28" aria-label="Go to a passage" aria-invalid={!!searchError} aria-describedby={searchError ? 'sr-search-error' : undefined}
                  onChange={(e) => { setSearch(e.target.value); setSearchError('') }} enterKeyHint="go" />
              </form>
            )}
          </div>
          <div className="sr-toolbar-side">
            <button type="button" className="sr-icon" aria-label={prev ? `Previous chapter: ${prev}` : 'No previous chapter'} title={prev} disabled={!prev} onClick={() => prev && go(prev)}><ChevronLeft size={18} /></button>
            <button type="button" className="sr-icon" aria-label={next ? `Next chapter: ${next}` : 'No next chapter'} title={next} disabled={!next} onClick={() => next && go(next)}><ChevronRight size={18} /></button>
            <ReadingPrefs />
            {!focus && <>
              <div ref={tools.ref} className="sr-pop-anchor">
                <button type="button" className="sr-icon" aria-label="Study tools" title="Study tools" aria-expanded={tools.open} onClick={() => tools.setOpen((o) => !o)}><Wrench size={17} /></button>
                {tools.open && (
                  <div className="sr-menu sr-tools" role="menu">
                    <button type="button" role="menuitem" disabled={!passage} onClick={() => { tools.setOpen(false); setSelected(null); setAnnotating((a) => !a) }}><PenLine size={16} aria-hidden="true" />{annotating ? 'Stop annotating' : 'Annotate passage'}</button>
                    <button type="button" role="menuitem" disabled={!passage} onClick={() => { tools.setOpen(false); toggle('notes') }}><NotebookPen size={16} aria-hidden="true" />{side === 'notes' ? 'Hide notes' : 'Notes'}</button>
                    <button type="button" role="menuitem" disabled={!study} onClick={() => { tools.setOpen(false); setExporting(true) }}><Download size={16} aria-hidden="true" />Download study (PDF)</button>
                    <button type="button" role="menuitem" disabled={!passage} onClick={() => { tools.setOpen(false); enterPresent() }}><Presentation size={16} aria-hidden="true" />Presentation mode</button>
                    {legacy && <button type="button" role="menuitem" onClick={() => { tools.setOpen(false); void exportLegacyStudies() }}><FileDown size={16} aria-hidden="true" />Export older saved notes</button>}
                    <p className="sr-menu-note">Annotations and notes are temporary and stay only in this tab.</p>
                  </div>
                )}
              </div>
              <button type="button" className="sr-icon" aria-label="Commentary" title="Commentary" aria-pressed={side === 'commentary'} onClick={() => toggle('commentary')}><LibraryBig size={17} /></button>
              <button type="button" className="sr-icon" aria-label="Previous Service Review" title="Previous Service Review" aria-pressed={side === 'review'} onClick={() => toggle('review')}><MessagesSquare size={17} /></button>
            </>}
            {!focus && <button type="button" className="sr-icon sr-present-btn" aria-label="Presentation mode" title="Presentation mode" onClick={enterPresent}><Presentation size={17} /></button>}
            <button type="button" className={'sr-icon' + (focus ? ' is-on' : '')} aria-label={focus ? 'Exit focus reading' : 'Focus reading'} title={focus ? 'Exit focus reading (Esc)' : 'Focus reading'} aria-pressed={focus} onClick={() => setFocus(!focus)}>
              {focus ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
            </button>
          </div>
        </div>
        {searchError && <p id="sr-search-error" role="alert" className="sr-search-error">{searchError}</p>}

        {presenting && (
          <div ref={dock} className="sp-dock" data-bar={present.bar}>
            {collapsed ? (
              <button type="button" className="sp-collapsed" onClick={() => setCollapsed(false)}>{present.bar === 'top' ? <ChevronsDown size={15} aria-hidden="true" /> : <ChevronsUp size={15} aria-hidden="true" />} Show controls</button>
            ) : (
              <>
                <div className="sp-bar" role="toolbar" aria-label="Presentation">
                  <BookPicker reference={reference} go={(r) => go(r)} />
                  {translation}
                  <button type="button" className="sr-icon" aria-label={prev ? `Previous chapter: ${prev}` : 'No previous chapter'} title={prev} disabled={!prev} onClick={() => prev && go(prev)}><ChevronLeft size={18} /></button>
                  <button type="button" className="sr-icon" aria-label={next ? `Next chapter: ${next}` : 'No next chapter'} title={next} disabled={!next} onClick={() => next && go(next)}><ChevronRight size={18} /></button>
                  <span className="sp-sep" aria-hidden="true" />
                  <button type="button" className="sr-icon" aria-label="Smaller" title="Smaller" disabled={present.zoom <= 0.8} onClick={() => zoomBy(-0.1)}><span className="text-[12px] font-semibold">A−</span></button>
                  <output className="sp-zoom" aria-label="Zoom">{Math.round(present.zoom * 100)}%</output>
                  <button type="button" className="sr-icon" aria-label="Larger" title="Larger" disabled={present.zoom >= 2.4} onClick={() => zoomBy(0.1)}><span className="text-[16px] font-semibold">A+</span></button>
                  <PresentMenu present={present} change={(p) => setPresent((cur) => ({ ...cur, ...p }))} />
                  <button type="button" className="sr-icon" aria-label={present.look === 'dark' ? 'Light presentation' : 'Dark presentation'} title={present.look === 'dark' ? 'Light' : 'Dark'} onClick={() => setPresent((p) => ({ ...p, look: p.look === 'dark' ? 'light' : 'dark' }))}>{present.look === 'dark' ? <Sun size={17} /> : <Moon size={17} />}</button>
                  <span className="sp-sep" aria-hidden="true" />
                  <button type="button" className={'sr-icon' + (annotating ? ' is-on' : '')} aria-label="Annotation tools" title="Annotation tools" aria-pressed={annotating} onClick={() => { setSelected(null); setAnnotating((a) => !a) }}><PenLine size={17} /></button>
                  <button type="button" className="sr-icon" aria-label="Hide controls" title="Hide controls" onClick={() => setCollapsed(true)}>{present.bar === 'top' ? <ChevronsUp size={17} /> : <ChevronsDown size={17} />}</button>
                  <button type="button" className="sr-icon" aria-label="Exit presentation" title="Exit presentation (Esc)" onClick={exitPresent}><Minimize2 size={17} /></button>
                </div>
                {annotating && toolbar}
              </>
            )}
          </div>
        )}
        <div className={'sr-body' + (side && !focus && !presenting && wide ? ' has-side' : '')}>
          <div className="sr-reader" onClick={(e) => {
            const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[data-go]')
            if (a && !e.metaKey && !e.ctrlKey) { e.preventDefault(); go(a.dataset.go!); window.scrollTo({ top: 0 }) }
          }}>
            {error ? (
              <div role="alert" className="sr-error">
                <p>{error}</p>
                <button type="button" className={secondaryButton} onClick={() => go(ref, false)}>Try Again</button>
              </div>
            ) : !passage || !study ? (
              <Skeleton label="Opening passage…" className="sr-reading sr-skeleton">
                <Bar kind="title" w="40%" h={34} />
                <Bar w="26%" h={11} />
                <TextLines count={9} last="52%" />
              </Skeleton>
            ) : (
              <>
                {annotating && !presenting && <div className="sr-annotate">{toolbar}</div>}
                <Reading passage={passage} pageKey={pageKey} settings={settings} tools={annotating} zoom={present.zoom} presenting={presenting} selected={selected} onSelect={setSelected} />
              </>
            )}
          </div>
          {side && !focus && !presenting && (
            <aside className={'sr-side' + (wide ? '' : ' is-sheet')} aria-label={side === 'commentary' ? 'Commentary' : side === 'review' ? 'Previous Service Review' : 'Notes'}>
              <header className="sr-side-head">
                <h2>{side === 'commentary' ? 'Commentary' : side === 'review' ? 'Previous Service Review' : 'Notes'}</h2>
                <button type="button" className="sr-icon" aria-label="Close panel" onClick={() => setSide(null)}><X size={18} /></button>
              </header>
              <div className="sr-side-body">
                {side === 'commentary' && (
                  <Suspense fallback={<p className="sr-muted">Opening commentary…</p>}>
                    <CommentaryPanel panel={commentary} reference={reference} change={setCommentary} close={() => { setCommentary({ ...commentary, independent: undefined }); setSide(null) }} />
                  </Suspense>
                )}
                {side === 'review' && (
                  <Suspense fallback={<p className="sr-muted">Opening the previous review…</p>}>
                    <PreviousMinutes focus={start.context} />
                  </Suspense>
                )}
                {side === 'notes' && study && (
                  <>
                    <p className="sr-temp"><Info size={14} aria-hidden="true" /> {TEMP}</p>
                    <label htmlFor="sr-notes" className="sr-notes-label">Notes on {reference}</label>
                    <textarea id="sr-notes" className="sr-notes" spellCheck={false} placeholder="Write observations, questions or reflections…" value={study.notes} onChange={(e) => editStudy(study.id, { notes: e.target.value })} />
                    <button type="button" className={primaryButton} onClick={() => setExporting(true)}><Download size={15} aria-hidden="true" /> Download study (PDF)</button>
                  </>
                )}
              </div>
            </aside>
          )}
        </div>
        {focus && <button type="button" className="sr-focus-exit" onClick={() => setFocus(false)}><Minimize2 size={15} aria-hidden="true" /> Exit focus</button>}
      </main>
    </>
  )
}

/** Before signing out with temporary annotations that haven't been downloaded. */
function LeaveStudyDialog({ onDownload, onDiscard, onCancel }: { onDownload: () => void; onDiscard: () => void; onCancel: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog ref={ref} aria-labelledby="leave-study-title" onCancel={(e) => { e.preventDefault(); onCancel() }}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-lg bg-surface p-5 text-ink shadow-[0_12px_32px_rgba(0,0,0,0.14)] backdrop:bg-black/30">
      <h2 id="leave-study-title" className="text-base font-semibold">Download your study first?</h2>
      <p className="mt-1 text-sm text-muted">Your annotations are temporary and will be lost when you leave this study. Download a copy before continuing.</p>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <button type="button" className={secondaryButton} onClick={onCancel}>Cancel</button>
        <button type="button" className={secondaryButton} onClick={onDiscard}>Discard and Continue</button>
        <button type="button" className={primaryButton} onClick={onDownload} autoFocus>Download Study</button>
      </div>
    </dialog>
  )
}

export default function StudyAreaPage({ onSignOut }: { onSignOut: () => void }) {
  const [opened, setOpened] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const onReady = useCallback(() => setOpened(true), [])
  const entry = useModuleEntry(opened ? 'ready' : 'loading')
  const signOut = () => {
    if (hasUnsavedStudies() || hasUnsavedAnnotations()) return setLeaving(true)
    clearStudies()
    clearAllAnnotations()
    onSignOut()
  }
  return (
    <div className="workspace study-page" data-module={entry.attr}>
      <Header module="study" onSignOut={signOut} />
      <ModuleLoading state={entry.state} {...MODULE_COPY.study} />
      <Workspace onReady={onReady} />
      {leaving && (
        <LeaveStudyDialog
          onCancel={() => setLeaving(false)}
          onDownload={() => { setLeaving(false); window.dispatchEvent(new Event('study:export')) }}
          onDiscard={() => { setLeaving(false); clearStudies(); clearAllAnnotations(); onSignOut() }}
        />
      )}
    </div>
  )
}
