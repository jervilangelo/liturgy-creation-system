import { setPaper, usePaper } from '../services/appearance'
import { lazy, Suspense, useCallback, useEffect, useState, memo, useRef, type CSSProperties } from 'react'
import {
  PenLine,
  Type,
  LibraryBig,
  BookOpen,
  Download,
  ChevronDown,
  Maximize2,
  Minimize2,
  PanelRight,
  Plus,
  Info,
} from 'lucide-react'
import { ESV_COPYRIGHT, type Passage } from '../../shared/scripture'
import { fetchPassage } from '../services/scripture'
import { editions, referenceKey, type Edition } from '../../shared/editions'
import { preference, remember, reportView } from '../services/edition'
import {
  layerFor,
  createStudy,
  editStudy,
  deleteStudy,
  clearStudies,
  hasUnsavedStudies,
  visitReference,
  openStudy,
  useStudies,
  type Study,
} from '../services/studies'
import { Header } from '../components/Header'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { ModuleLoading } from '../components/ModuleLoading'
import { MODULE_COPY, useModuleEntry } from '../components/moduleEntry'
import { primaryButton, secondaryButton } from '../components/ActionButtons'
import { PassageText } from '../components/scripture/PassageModal'
import { Navigation } from '../components/study/Navigation'
import { MomDisclosure, MomPane } from '../components/study/MomPane'
import { useWide } from '../hooks/useWide'
import '../components/study/study.css'

import { Bar, Skeleton, TextLines } from '../components/Skeleton'
import type { Panel } from '../components/study/Commentary'
const CommentaryPanel = lazy(() => import('../components/study/Commentary'))
const StudyExport = lazy(() => import('../components/study/StudyExport'))
const Annotations = lazy(() => import('../components/study/Annotations'))
// Previous MOM is its own pane beside the Scripture (MomPane), not a tab.
const tabs = ['Reader', 'Personal Notes', 'My Studies'] as const
type Tab = (typeof tabs)[number] | 'Commentary'
const stamp = (ms: number) =>
  new Date(ms).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' })

const Reading = memo(function Reading({
  passage,
  id,
  size,
  width,
  layout,
  marks,
}: { passage: Passage } & Pick<Study, 'id' | 'size' | 'width' | 'layout' | 'marks'>) {
  const [drawing, setDrawing] = useState(!!marks.length)
  const edition = passage.edition ?? 'ESV'
  useEffect(() => {
    const token = passage.fumsToken
    if (!token) return
    const frame = requestAnimationFrame(() => reportView(token))
    return () => cancelAnimationFrame(frame)
  }, [passage])
  return (
    <article
      onCopy={(e) => {
        if (edition !== 'ESV') e.preventDefault()
      }}
      className={'study-reading mx-auto ' + (drawing ? 'is-drawing' : '')}
      style={{ maxWidth: width, '--passage-size': size + 'px' } as CSSProperties}
    >
      <div className="chapter-heading">
        <h1>
          {passage.canonical} <span className="text-sm text-muted">{edition}</span>
        </h1>
        {!drawing && (
          <button
            className="study-btn mark-entry"
            title={marks.length ? 'Show annotations' : 'Annotate passage'}
            aria-label={marks.length ? 'Show annotations' : 'Annotate passage'}
            onClick={() => setDrawing(true)}
          >
            <PenLine size={17} />
            <span>{marks.length ? 'Show annotations' : 'Annotate passage'}</span>
          </button>
        )}
      </div>
      {passage.limited && (
        <p role="alert" className="mb-4 text-sm text-notice-ink">
          The provider may have shortened this selection. Try a smaller range.
        </p>
      )}
      {drawing ? (
        <Suspense fallback={<p>Loading annotation tools…</p>}>
          <Annotations
            edition={edition}
            text={passage.text}
            id={id}
            width={width}
            size={size}
            layout={layout}
            marks={marks}
            exit={() => setDrawing(false)}
          />
        </Suspense>
      ) : (
        <>
          <div className="reader-prose">
            <PassageText text={passage.text} canonical={passage.canonical} />
          </div>
        </>
      )}
      <p className="mt-6 border-t border-rule pt-4 text-xs leading-relaxed text-muted">
        {edition !== 'ESV' ? (
          <>
            {passage.copyright} · <a href="https://www.api.bible/">API.Bible</a>
          </>
        ) : (
          <>
            {ESV_COPYRIGHT}{' '}
            <a className="underline" target="_blank" rel="noopener noreferrer" href="https://www.esv.org/">
              ESV.org
            </a>
          </>
        )}
      </p>
    </article>
  )
})

function Library({
  items,
  selected,
  edition,
  choose,
  remove,
}: {
  items: Study[]
  selected: string
  edition: Edition
  choose: (s: Study) => void
  remove: (s: Study) => void
}) {
  const [q, setQ] = useState('')
  const matches = items.filter((s) =>
    [s.title, s.reference, s.notes].some((v) => v.toLowerCase().includes(q.trim().toLowerCase())),
  )
  return (
    <>
      <input
        type="search"
        className="study-input w-full"
        aria-label="Search studies"
        placeholder="Search studies"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      {!matches.length && <p className="my-4 text-muted">No matching studies.</p>}
      <ul className="study-library">
        {matches.map((s) => (
          <li key={s.id} aria-current={selected === s.id ? 'true' : undefined}>
            <button
              className="w-full text-left leading-6 wrap-anywhere hover:text-accent"
              onClick={() => choose(s)}
            >
              <strong className="block font-semibold">{s.title || 'Untitled study'}</strong>
              <span className="text-accent">
                {s.reference} ·{' '}
                {[
                  ...(s.marks.length ? ['ESV'] : []),
                  ...Object.entries(s.layers ?? {})
                    .filter(([, l]) => l.marks.length)
                    .map(([key]) => key),
                ].join(', ') || edition}
              </span>{' '}
              · {s.notes ? 'Notes' : 'No notes'} ·{' '}
              {s.marks.length || Object.values(s.layers ?? {}).some((l) => l.marks.length)
                ? 'Annotated'
                : 'No marks'}
              <span className="block text-xs leading-5 text-muted">
                Created {stamp(s.created)} · Updated {stamp(s.updated)}
              </span>
            </button>
            <div className="flex flex-wrap">
              <button
                className="study-btn"
                onClick={() => {
                  const name = window.prompt('Rename study', s.title)
                  if (name?.trim()) editStudy(s.id, { title: name })
                }}
              >
                Rename
              </button>
              <button className="study-btn" onClick={() => choose(createStudy(s.reference, s))}>
                Duplicate
              </button>
              <button className="study-btn" onClick={() => remove(s)}>
                Delete
              </button>
            </div>
          </li>
        ))}
      </ul>
    </>
  )
}

function Workspace({ onReady }: { onReady: () => void }) {
  const { items, current } = useStudies()
  const active = items.find((s) => s.id === current)
  const [edition, setEdition] = useState<Edition>(preference)
  const [ref, setRef] = useState(
    () => new URLSearchParams(location.search).get('passage') || active?.reference || 'John 1',
  )
  const [passage, setPassage] = useState<Passage>()
  const [error, setError] = useState('')
  const [attempt, retry] = useState(0)
  const opened = !!passage || !!error
  useEffect(() => {
    if (opened) onReady()
  }, [opened, onReady])
  const [tab, setTab] = useState<Tab>(() =>
    matchMedia('(min-width: 1024px)').matches ? 'Personal Notes' : 'Reader',
  )
  const [exporting, setExporting] = useState(false)
  const [panel, setPanel] = useState<Panel>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('study-commentary') || '{}')
      return {
        source: saved.source === 'spurgeon' ? 'spurgeon' : 'henry',
        size: saved.size >= 14 && saved.size <= 26 ? Number(saved.size) : 17,
      }
    } catch {
      return { source: 'henry', size: 17 }
    }
  })
  const [focus, setFocus] = useState(false)
  const wide = useWide()
  const [confirm, setConfirm] = useState<{ study: Study; notes: boolean }>()
  const reader = useRef<HTMLDivElement>(null)
  const paper = usePaper()
  const settings = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    function outside(event: PointerEvent | KeyboardEvent) {
      const node = settings.current
      if (!node?.open) return
      if (event instanceof KeyboardEvent) {
        if (event.key !== 'Escape') return
        node.querySelector('summary')?.focus()
      } else if (node.contains(event.target as Node)) return
      node.open = false
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', outside)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', outside)
    }
  }, [])
  const [side, setSide] = useState(() => {
    try {
      const width = Number(localStorage.getItem('study-sidebar'))
      if (width >= 330 && width <= 540) return width
    } catch {
      /* storage disabled */
    }
    return 390
  })
  useEffect(() => {
    try {
      localStorage.setItem('study-sidebar', String(side))
      localStorage.setItem('study-commentary', JSON.stringify({ source: panel.source, size: panel.size }))
    } catch {
      /* settings stay in memory */
    }
  }, [side, panel.source, panel.size])
  const go = (next: string) => {
    setError('')
    setPassage(undefined)
    setRef(next)
    retry((n) => n + 1)
    setTab((t) => (matchMedia('(min-width: 1024px)').matches ? t : 'Reader'))
  }

  useEffect(() => {
    let live = true
    fetchPassage(ref, edition)
      .then((p) => {
        if (!live) return
        setPassage(p)
        visitReference(p.canonical)
        window.history.replaceState(null, '', location.pathname + '?passage=' + encodeURIComponent(p.canonical))
      })
      .catch((e: Error) => {
        if (live) setError(e.message || 'Could not open this passage.')
      })
    return () => {
      live = false
    }
    // Look up only on navigation, never when the local document changes.
  }, [ref, attempt, edition])
  // The leave dialog's Download Study opens the export.
  useEffect(() => {
    const open = () => setExporting(true)
    window.addEventListener('study:export', open)
    return () => window.removeEventListener('study:export', open)
  }, [])

  const choose = (s: Study) => {
    openStudy(s.id)
    go(s.reference)
    setTab(matchMedia('(min-width: 1024px)').matches ? 'Personal Notes' : 'Reader')
  }
  const layer = active && layerFor(active, edition)
  const study =
    active && layer && referenceKey(active.reference) === referenceKey(passage?.canonical ?? ref)
      ? { ...active, marks: layer.marks, layout: layer.layout }
      : undefined
  const sidebar = !focus && tab !== 'Reader'
  const reference = passage?.canonical ?? ref
  return (
    <>
      {exporting && study && (
        <Suspense fallback={<p role="status">Opening preview…</p>}>
          <StudyExport
            edition={edition}
            selection={{ source: panel.source, ref: panel.independent ?? reference }}
            study={study}
            passage={passage}
            close={() => setExporting(false)}
          />
        </Suspense>
      )}
      <main
        hidden={exporting && !!study}
        className="study-shell print:hidden mx-auto max-w-[1440px] px-2 py-3 sm:px-6"
      >
        <div className="study-actions">
          <div className="study-identity">
            <BookOpen aria-hidden="true" className="size-5 shrink-0 text-accent" />
            <strong title={study?.title || reference}>{study?.title || reference}</strong>
            <span className="study-temp-note" title="Annotations are temporary. Download your study before leaving or refreshing this page.">
              <Info size={13} aria-hidden="true" />
              <span>Annotations are temporary. Download your study before leaving or refreshing this page.</span>
            </span>
          </div>
          {!focus && (
            <button
              aria-label="Commentary"
              title="Commentary"
              className="study-btn"
              aria-pressed={tab === 'Commentary'}
              onClick={() => {
                if (tab === 'Commentary') setPanel({ ...panel, independent: undefined })
                setTab(tab === 'Commentary' ? 'Reader' : 'Commentary')
              }}
            >
              <LibraryBig size={17} />
              <span className="hidden sm:inline">Commentary</span>
            </button>
          )}
          <button
            className="study-btn"
            aria-label={focus ? 'Exit focus' : 'Focus'}
            title={focus ? 'Exit focus' : 'Focus'}
            onClick={() => setFocus(!focus)}
          >
            {focus ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
            <span className="hidden sm:inline">{focus ? 'Exit focus' : 'Focus'}</span>
          </button>
          {!focus && (
            <>
              <button
                aria-label="Export PDF"
                title="Export PDF"
                className="study-btn"
                disabled={!study}
                onClick={() => setExporting(true)}
              >
                <Download size={16} />
                <span className="hidden sm:inline">Export PDF</span>
              </button>
              <button
                className={primaryButton + ' study-primary'}
                aria-label="New Study"
                title="New Study"
                disabled={!passage}
                onClick={() => {
                  createStudy(reference)
                  setTab('Personal Notes')
                }}
              >
                <Plus size={16} />
                <span className="hidden sm:inline">New Study</span>
              </button>
              <button
                title="Toggle sidebar"
                aria-label="Toggle sidebar"
                aria-pressed={sidebar}
                className="study-btn max-lg:hidden"
                onClick={() => setTab(sidebar ? 'Reader' : 'Personal Notes')}
              >
                <PanelRight size={17} />
              </button>
            </>
          )}
        </div>

        {!focus && (
          <nav aria-label="Study panels" className="study-segments mobile-segments grid grid-cols-3 lg:hidden">
            {tabs.map((name, i) => (
              <button key={name} aria-pressed={tab === name} className="study-btn" onClick={() => setTab(name)}>
                {['Reader', 'Notes', 'Studies'][i]}
              </button>
            ))}
          </nav>
        )}
        <div
          className="study-board has-split grid grid-cols-1"
          style={
            {
              '--side': 'min(' + side + 'px, 42vw)',
              '--cols': ['minmax(0,1fr)', wide && !focus && 'auto', sidebar && 'var(--side)'].filter(Boolean).join(' '),
            } as CSSProperties
          }
        >
          <div ref={reader} className={'study-reader study-card ' + (sidebar ? 'max-lg:hidden' : '')}>
            <Navigation key={reference} reference={reference} go={go}>
              <div className="relative rounded-md focus-within:ring-2">
                <span aria-hidden className="study-btn text-accent">
                  {edition}
                  <ChevronDown size={14} />
                </span>
                <select
                  aria-label="Bible translation"
                  className="absolute inset-0 w-full cursor-pointer opacity-0"
                  value={edition}
                  onChange={(e) => {
                    const next = e.target.value as Edition
                    remember(next)
                    setEdition(next)
                    go(reference)
                  }}
                >
                  {Object.entries(editions).map(([key, item]) => (
                    <option key={key} value={key}>
                      {key} — {item.name}
                    </option>
                  ))}
                </select>
              </div>
            </Navigation>
            {error ? (
              <p role="alert" className="my-8 text-danger">
                {error}{' '}
                <button className="study-btn" onClick={() => go(ref)}>
                  Retry
                </button>
              </p>
            ) : !passage ? (
              <Skeleton label="Opening passage…" className="passage-skeleton">
                <Bar kind="title" w="34%" h={30} />
                <Bar w="18%" h={10} />
                <TextLines count={6} last="44%" />
              </Skeleton>
            ) : !study ? (
              <p className="my-6">Create a new study to continue.</p>
            ) : (
              <>
                <details ref={settings} className="reading-settings">
                  <summary aria-label="Reading settings" title="Reading settings" className="study-btn">
                    <Type size={17} />
                  </summary>
                  <div className="flex flex-wrap gap-4">
                    <label className="flex items-center gap-2" title="Use a light page for dark ink">
                      <input type="checkbox" checked={paper} onChange={e => setPaper(e.target.checked)} />
                      Paper Mode
                    </label>
                    {study.layout && (
                      <p className="basis-full text-muted">
                        Annotated pages keep their original line breaks. Switch to Reader for adjustable text.
                      </p>
                    )}
                    <label>
                      Text size {study.size}px{' '}
                      <input
                        type="range"
                        min="16"
                        max="28"
                        value={study.size}
                        onChange={(e) => editStudy(study.id, { size: +e.target.value })}
                      />
                    </label>
                    <label>
                      Reading width{' '}
                      <input
                        type="range"
                        min="440"
                        max="900"
                        value={study.width}
                        onChange={(e) => editStudy(study.id, { width: +e.target.value })}
                      />
                    </label>
                    {sidebar && (
                      <label className="max-lg:hidden">
                        Panel width{' '}
                        <input
                          type="range"
                          min="330"
                          max="540"
                          value={side}
                          onChange={(e) => setSide(+e.target.value)}
                        />
                      </label>
                    )}
                  </div>
                </details>
                <Reading
                  key={study.id + edition}
                  passage={passage}
                  id={study.id}
                  size={study.size}
                  width={study.width}
                  layout={study.layout}
                  marks={study.marks}
                />
              </>
            )}
          </div>
          {wide && !focus && <MomPane />}
          {!wide && !focus && tab === 'Reader' && <MomDisclosure />}
          {sidebar && (
            <aside className={'study-panel study-card text-sm'}>
              <div className="study-segments panel-switch max-lg:hidden">
                {tabs.slice(1).map((name, i) => (
                  <button
                    key={name}
                    aria-pressed={tab === name}
                    className="study-btn"
                    onClick={() => setTab(name)}
                  >
                    {['Notes', 'My Studies'][i]}
                  </button>
                ))}
              </div>
              <div key={tab} className={'panel-content ' + (tab === 'Commentary' ? 'has-commentary' : '')}>
                {tab === 'Commentary' && (
                  <Suspense fallback={<p className="study-loading">Opening commentary…</p>}>
                    <CommentaryPanel
                      panel={panel}
                      reference={reference}
                      change={setPanel}
                      close={() => {
                        setPanel({ ...panel, independent: undefined })
                        setTab('Reader')
                      }}
                    />
                  </Suspense>
                )}
                {tab === 'Personal Notes' &&
                  (study ? (
                    <>
                      <label className="note-title">
                        Study title
                        <input
                          className="study-input mt-1 w-full"
                          value={study.title}
                          onChange={(e) => editStudy(study.id, { title: e.target.value })}
                        />
                      </label>
                      <div className="mt-4 flex items-center justify-between">
                        <label htmlFor="study-notes" className="font-semibold">
                          Personal notes
                        </label>
                        <button
                          disabled={!study.notes}
                          className="study-btn"
                          onClick={() => setConfirm({ study, notes: true })}
                        >
                          Clear notes
                        </button>
                      </div>
                      <textarea
                        id="study-notes"
                        spellCheck={false}
                        autoComplete="off"
                        placeholder="Write observations, questions or reflections…"
                        value={study.notes}
                        onChange={(e) => editStudy(study.id, { notes: e.target.value })}
                        className="study-notepad"
                      />
                    </>
                  ) : (
                    <p>Open a passage to write notes.</p>
                  ))}
                {tab === 'My Studies' && (
                  <Library
                    selected={current}
                    edition={edition}
                    items={items}
                    choose={choose}
                    remove={(s) => setConfirm({ study: s, notes: false })}
                  />
                )}
                {tab !== 'Commentary' && (
                  <p className="mt-3 text-xs leading-5 text-muted">
                    Notes and annotations stay only in this tab and aren’t saved anywhere. Reloading or closing the
                    page clears them, so download your study first. Other people, even on this account, never see them.
                  </p>
                )}
              </div>
            </aside>
          )}
        </div>
        <ConfirmDialog
          open={!!confirm}
          title={confirm?.notes ? 'Clear notes?' : 'Delete this study?'}
          message={
            'This permanently removes ' +
            (confirm?.notes ? 'the notes for ' : 'the study ') +
            (confirm?.study.title || reference) +
            ' from this browser.'
          }
          confirmLabel={confirm?.notes ? 'Clear notes' : 'Delete study'}
          onCancel={() => setConfirm(undefined)}
          onConfirm={() => {
            if (!confirm) return
            if (confirm.notes) editStudy(confirm.study.id, { notes: '' })
            else {
              const next = items.find((s) => s.id !== confirm.study.id)
              deleteStudy(confirm.study.id)
              if (next && active?.id === confirm.study.id) choose(next)
            }
            setConfirm(undefined)
          }}
        />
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
    if (hasUnsavedStudies()) return setLeaving(true)
    clearStudies()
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
          onDiscard={() => { setLeaving(false); clearStudies(); onSignOut() }}
        />
      )}
    </div>
  )
}
