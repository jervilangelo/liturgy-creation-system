import { lazy, Suspense, useEffect, useState, memo, useRef, type CSSProperties } from 'react'
import { LibraryBig, BookOpen, Download, ChevronDown, Maximize2, Minimize2, PanelRight, Plus } from 'lucide-react'
import { ESV_COPYRIGHT, type Passage } from '../../shared/scripture'
import { fetchPassage } from '../services/scripture'
import { editions, referenceKey, type Edition } from '../../shared/editions'
import { preference, remember, reportView } from '../services/edition'
import {
  layerFor,
  createStudy,
  editStudy,
  deleteStudy,
  flush,
  visitReference,
  loadStudies,
  openStudy,
  useStudies,
  type Study,
} from '../services/studies'
import { Header } from '../components/Header'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { LoadingScreen } from '../components/LoadingScreen'
import { primaryButton } from '../components/ActionButtons'
import { PassageText } from '../components/scripture/PassageModal'
import { Navigation } from '../components/study/Navigation'
import { PreviousMinutes } from '../components/study/PreviousMinutes'
import '../components/study/study.css'

import type { Panel } from '../components/study/Commentary'
const CommentaryPanel = lazy(() => import('../components/study/Commentary'))
const StudyExport = lazy(() => import('../components/study/StudyExport'))
const Annotations = lazy(() => import('../components/study/Annotations'))
const tabs = ['Reader', 'Personal Notes', 'Previous MOM', 'My Studies'] as const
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
      className="mx-auto mt-5"
      style={{ maxWidth: width, '--passage-size': size + 'px' } as CSSProperties}
    >
      <h1 className="mb-4 text-xl font-semibold tracking-tight">
        {passage.canonical} <span className="text-sm text-muted">{edition}</span>
      </h1>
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
          <button className="study-btn mb-3" onClick={() => setDrawing(true)}>
            {marks.length ? 'Show annotations' : 'Annotate passage'}
          </button>
          <PassageText text={passage.text} canonical={passage.canonical} />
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
  choose,
  remove,
}: {
  items: Study[]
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
      <ul className="divide-y divide-rule">
        {matches.map((s) => (
          <li key={s.id} className="py-3">
            <button
              className="w-full text-left leading-6 wrap-anywhere hover:text-accent"
              onClick={() => choose(s)}
            >
              <strong className="block font-semibold">{s.title || 'Untitled study'}</strong>
              {s.reference} · {s.notes ? 'Notes' : 'No notes'} ·{' '}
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

function Workspace() {
  const { items, current, status } = useStudies()
  const active = items.find((s) => s.id === current)
  const [edition, setEdition] = useState<Edition>(preference)
  const [ref, setRef] = useState(
    () => new URLSearchParams(location.search).get('passage') || active?.reference || 'John 1',
  )
  const [passage, setPassage] = useState<Passage>()
  const [error, setError] = useState('')
  const [attempt, retry] = useState(0)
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
  const [confirm, setConfirm] = useState<{ study: Study; notes: boolean }>()
  const reader = useRef<HTMLDivElement>(null)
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
  useEffect(() => () => flush(), [])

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
  if (exporting && study)
    return (
      <Suspense fallback={<p role="status">Opening preview…</p>}>
        <StudyExport
          edition={edition}
          selection={{ source: panel.source, ref: panel.independent ?? reference }}
          study={study}
          passage={passage}
          close={() => setExporting(false)}
        />
      </Suspense>
    )
  return (
    <main className="study-shell print:hidden mx-auto max-w-[1440px] px-2 py-3 sm:px-6">
      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        <div className="flex min-w-0 basis-full items-center gap-2 sm:flex-1">
          <BookOpen aria-hidden="true" className="size-5 shrink-0 text-accent" />
          <span className="font-semibold wrap-anywhere">{study?.title || reference}</span>
        </div>
        <span role="status" className="text-xs text-muted max-sm:order-last max-sm:basis-full">
          {status === 'Saved' ? 'Saved locally' : status}
        </span>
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
        <button className="study-btn" onClick={() => setFocus(!focus)}>
          {focus ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          {focus ? 'Exit focus' : 'Focus'}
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
              className={primaryButton}
              disabled={!passage}
              onClick={() => {
                createStudy(reference)
                setTab('Personal Notes')
              }}
            >
              <Plus size={16} />
              New Study
            </button>
            <button
              aria-label="Toggle sidebar"
              className="study-btn max-lg:hidden"
              onClick={() => setTab(sidebar ? 'Reader' : 'Personal Notes')}
            >
              <PanelRight size={17} />
            </button>
          </>
        )}
      </div>
      {status === 'Unavailable' && (
        <p role="alert" className="mb-3 rounded bg-notice-bg p-3 text-sm text-notice-ink">
          Browser storage unavailable. Changes are only in memory. Copy your notes before leaving.
          <button className="study-btn" onClick={loadStudies}>
            Retry
          </button>
        </p>
      )}
      {!focus && (
        <nav aria-label="Study panels" className="mb-3 grid grid-cols-4 gap-1 lg:hidden">
          {tabs.map((name, i) => (
            <button key={name} aria-pressed={tab === name} className="study-btn" onClick={() => setTab(name)}>
              {['Reader', 'Notes', 'MOM', 'Studies'][i]}
            </button>
          ))}
        </nav>
      )}
      <div
        className={
          'grid grid-cols-1 items-start gap-4 ' + (sidebar ? 'lg:grid-cols-[minmax(0,1fr)_var(--side)]' : '')
        }
        style={{ '--side': side + 'px' } as CSSProperties}
      >
        <div ref={reader} className={'study-card ' + (sidebar ? 'max-lg:hidden' : '')}>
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
            <p role="status" className="py-12 text-center text-muted">
              Opening passage…
            </p>
          ) : !study ? (
            <p className="my-6">Create a new study to continue.</p>
          ) : (
            <>
              <details className="my-3 text-sm">
                <summary className="inline-flex min-h-10 cursor-pointer items-center gap-2 text-muted">
                  Reading settings <ChevronDown size={14} />
                </summary>
                <div className="flex flex-wrap gap-4">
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
        {sidebar && (
          <aside
            className={
              'study-card text-sm lg:sticky lg:top-3 ' +
              (tab === 'Commentary' ? '' : 'lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto')
            }
          >
            <div className="mb-4 flex flex-wrap gap-1 border-b border-rule pb-2 max-lg:hidden">
              {tabs.slice(1).map((name, i) => (
                <button key={name} aria-pressed={tab === name} className="study-btn" onClick={() => setTab(name)}>
                  {['Notes', 'Previous MOM', 'My Studies'][i]}
                </button>
              ))}
            </div>
            {tab === 'Commentary' && (
              <Suspense fallback={<p>Opening commentary…</p>}>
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
                  <label className="font-medium">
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
                    className="min-h-[45dvh] w-full resize-y rounded-md border border-control p-3 text-base leading-7"
                  />
                </>
              ) : (
                <p>Open a passage or a saved study to write notes.</p>
              ))}
            {tab === 'My Studies' && (
              <Library items={items} choose={choose} remove={(s) => setConfirm({ study: s, notes: false })} />
            )}
            {tab === 'Previous MOM' && <PreviousMinutes />}
            {tab !== 'Previous MOM' && tab !== 'Commentary' && (
              <p className="mt-3 text-xs leading-5 text-muted">
                Local to this browser profile. Anyone using this profile can see these studies. Clearing browser
                data can permanently erase them.
              </p>
            )}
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
  )
}

export default function StudyAreaPage({ onSignOut }: { onSignOut: () => void }) {
  const { status } = useStudies()
  return (
    <div className="study-page">
      <Header module="study" onSignOut={onSignOut} />
      {status === 'Opening' ? <LoadingScreen status="loading" /> : <Workspace />}
    </div>
  )
}
