import {
  AlertTriangle,
  CalendarDays,
  Check,
  ChevronRight,
  ExternalLink,
  FileText,
  Globe,
  History,
  ImageIcon,
  QrCode,
  RefreshCw,
  Send,
  Trash2,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { DESTINATIONS, EXPECTED_PAGES, WEBSITE_URL, type Destination } from '../../shared/publishing'
import { primaryButton, secondaryButton } from '../components/ActionButtons'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { Header } from '../components/Header'
import { ModuleLoading } from '../components/ModuleLoading'
import { MODULE_COPY, useModuleEntry } from '../components/moduleEntry'
import { Activity, Bar, Skeleton } from '../components/Skeleton'
import { Toast } from '../components/Toast'
import { useSongLibrary } from '../hooks/useSongLibrary'
import { navigate } from '../lib/router'
import { supabase } from '../lib/supabase'
import { croppedOnWebsite, preparePdf, preparePng, renderCover, type PreparedFile } from '../misc/cover'
import { Dropzone } from '../misc/Dropzone'
import { fetchTargets, publish, type TargetStatus } from '../misc/publishApi'
import { findUpcoming, liturgyStamp, type Upcoming } from '../misc/upcoming'
import { formatServiceDate } from '../utils/dateUtils'
import '../misc/misc.css'

type Source = 'generated' | 'manual'
/** A file made ready for one destination, tied to the Sunday and liturgy version it was prepared for. */
interface Prepared {
  file: PreparedFile & { preview?: Blob }
  date: string
  version: number
}
interface PublicationRow {
  id: string
  destination: Destination
  service_date: string
  bulletin_type: string
  status: 'publishing' | 'published' | 'failed'
  source: Source
  file_name: string | null
  file_size: number
  page_count: number | null
  liturgy_version: number | null
  error: string | null
  started_at: string
  completed_at: string | null
}
type Job = { state: 'idle' | 'publishing' | 'published' | 'failed'; progress: number; message?: string }

const COLUMNS = 'id,destination,service_date,bulletin_type,status,source,file_name,file_size,page_count,liturgy_version,error,started_at,completed_at'
const size = (n: number) => (n >= 1024 * 1024 ? (n / 1024 / 1024).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB')
const when = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—'
const short = (iso: string) => formatServiceDate(iso).replace(/^[A-Za-z]+,\s*/, '')

/**
 * Points an image or link at a blob through a temporary URL, released when the blob changes or
 * the element goes. The URL lives only in the element, so it is never used after release.
 */
function useBlobSrc<T extends HTMLImageElement | HTMLAnchorElement>(blob: Blob | null | undefined) {
  const ref = useRef<T>(null)
  useEffect(() => {
    const el = ref.current
    if (!el || !blob) return
    const url = URL.createObjectURL(blob)
    if (el instanceof HTMLImageElement) el.src = url
    else el.href = url
    return () => URL.revokeObjectURL(url)
  }, [blob])
  return ref
}

export default function MiscellaneousPage({ onSignOut }: { onSignOut: () => void }) {
  const library = useSongLibrary()
  const find = useCallback((t: string) => library.find(t), [library])
  const [upcoming, setUpcoming] = useState<Upcoming | null | undefined>(undefined)
  const [history, setHistory] = useState<PublicationRow[] | null>(null)
  const [historyMissing, setHistoryMissing] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [checkedAt, setCheckedAt] = useState<string | null>(null)
  const [targets, setTargets] = useState<Record<Destination, TargetStatus> | { error: string } | null>(null)
  const [source, setSource] = useState<Source>('generated')
  const [generated, setGenerated] = useState<{ stamp: string; file?: PreparedFile; error?: string; stage?: string } | null>(null)
  const [manualPng, setManualPng] = useState<Prepared | null>(null)
  const [pdf, setPdf] = useState<Prepared | null>(null)
  const [preparing, setPreparing] = useState<Partial<Record<'png' | 'pdf', string>>>({})
  const [fileError, setFileError] = useState<Partial<Record<'png' | 'pdf', string>>>({})
  const [jobs, setJobs] = useState<Record<Destination, Job>>({ website: { state: 'idle', progress: 0 }, digital: { state: 'idle', progress: 0 } })
  const [confirm, setConfirm] = useState<{ picked: Set<Destination>; acks: Set<string> } | null>(null)
  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'error' }>()
  const [attempt, setAttempt] = useState(0)
  const toastTimer = useRef<number>(undefined)
  const notify = useCallback((message: string, error = false) => {
    window.clearTimeout(toastTimer.current)
    setToast({ message, tone: error ? 'error' : 'success' })
    toastTimer.current = window.setTimeout(() => setToast(undefined), 5000)
  }, [])

  // The upcoming liturgy and the publication record, kept current while the module is open.
  const refresh = useCallback(async () => {
    try {
      const [next, rows] = await Promise.all([
        findUpcoming(),
        supabase
          ? supabase.from('bulletin_publications').select(COLUMNS).order('started_at', { ascending: false }).limit(30)
          : Promise.resolve({ data: [], error: null }),
      ])
      setUpcoming(next)
      if (rows.error) {
        const missing = rows.error.code === 'PGRST205' || rows.error.code === '42P01'
        setHistoryMissing(missing)
        if (!missing) throw new Error(rows.error.message)
        setHistory([])
      } else setHistory(rows.data as PublicationRow[])
      setCheckedAt(new Date().toISOString())
      setLoadError('')
    } catch (e) {
      setLoadError((e as Error).message || 'Could not retrieve the upcoming liturgy.')
    }
  }, [])
  useEffect(() => {
    const t = window.setTimeout(() => void refresh(), 0)
    const every = window.setInterval(() => document.visibilityState === 'visible' && void refresh(), 60_000)
    const focus = () => void refresh()
    window.addEventListener('focus', focus)
    const channel = supabase
      ?.channel('misc-liturgies')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'liturgies' }, () => void refresh())
      .subscribe()
    return () => {
      window.clearTimeout(t)
      window.clearInterval(every)
      window.removeEventListener('focus', focus)
      if (channel) void supabase?.removeChannel(channel)
    }
  }, [refresh, attempt])
  useEffect(() => {
    let live = true
    fetchTargets().then(
      (t) => live && setTargets(t),
      (e: Error) => live && setTargets({ error: e.message }),
    )
    return () => {
      live = false
    }
  }, [attempt])

  const stamp = liturgyStamp(upcoming ?? null)
  const date = upcoming?.date ?? null
  const version = upcoming?.liturgy?.version ?? 0
  const locked = upcoming?.state === 'locked'
  const canGenerate = locked && upcoming?.templateId !== 'communion'

  // Files never follow a change of Sunday: they were prepared for the previous service.
  const [shownDate, setShownDate] = useState<string | null>(null)
  const [dropped, setDropped] = useState(false)
  if (date !== shownDate) {
    setShownDate(date)
    if (shownDate && (manualPng || pdf)) {
      setManualPng(null)
      setPdf(null)
      setDropped(true)
    }
  }

  // Locking the liturgy prepares the cover; any change to the liturgy prepares it again. One run
  // per liturgy version: a newer version supersedes a run still in progress.
  const runFor = useRef<string | null>(null)
  const [genAttempt, setGenAttempt] = useState(0)
  useEffect(() => {
    const run = stamp + '#' + genAttempt
    if (!canGenerate || !date || library.status === 'loading' || runFor.current === run) return
    const t = window.setTimeout(() => {
      runFor.current = run
      const current = () => runFor.current === run
      setGenerated({ stamp, stage: 'Retrieving finalized liturgy…' })
      renderCover(date, find, (stage) => current() && setGenerated({ stamp, stage })).then(
        (file) => current() && setGenerated({ stamp, file }),
        (e: Error) => current() && setGenerated({ stamp, error: e.message || 'The cover could not be generated.' }),
      )
    }, 0)
    return () => window.clearTimeout(t)
  }, [canGenerate, date, stamp, find, library.status, genAttempt])
  const cover = canGenerate && generated?.stamp === stamp ? generated : null

  const entry = useModuleEntry(loadError && upcoming === undefined ? 'failed' : upcoming === undefined || history === null ? 'loading' : 'ready')

  const lastPublished = (d: Destination) => history?.find((r) => r.destination === d && r.status === 'published') ?? null
  const website = lastPublished('website')
  const digital = lastPublished('digital')

  const websiteFile: { file: PreparedFile; source: Source; stale: boolean } | null =
    source === 'generated'
      ? cover?.file
        ? { file: cover.file, source, stale: false }
        : null
      : manualPng && manualPng.date === date
        ? { file: manualPng.file, source, stale: manualPng.version !== version }
        : null
  const pdfFile = pdf && pdf.date === date ? { file: pdf.file, source: 'manual' as const, stale: pdf.version !== version } : null
  const saved = !!upcoming?.liturgy
  const busy = jobs.website.state === 'publishing' || jobs.digital.state === 'publishing'
  const ready = { website: saved && !!websiteFile, digital: saved && !!pdfFile }

  async function choosePng(file: File) {
    setFileError((e) => ({ ...e, png: undefined }))
    setPreparing((p) => ({ ...p, png: 'Validating uploaded image…' }))
    try {
      if (file.size > DESTINATIONS.website.maxBytes) throw new Error('This image is larger than 25 MB.')
      const prepared = await preparePng(file)
      if (date) setManualPng({ file: prepared, date, version })
    } catch (e) {
      setFileError((x) => ({ ...x, png: (e as Error).message }))
    } finally {
      setPreparing((p) => ({ ...p, png: undefined }))
    }
  }
  async function choosePdf(file: File) {
    setFileError((e) => ({ ...e, pdf: undefined }))
    setPreparing((p) => ({ ...p, pdf: 'Validating uploaded PDF…' }))
    try {
      if (file.size > DESTINATIONS.digital.maxBytes) throw new Error('This PDF is larger than 60 MB.')
      const prepared = await preparePdf(file)
      if (date) setPdf({ file: prepared, date, version })
    } catch (e) {
      setFileError((x) => ({ ...x, pdf: (e as Error).message }))
    } finally {
      setPreparing((p) => ({ ...p, pdf: undefined }))
    }
  }

  function checksFor(d: Destination): { id: string; text: string }[] {
    const out: { id: string; text: string }[] = []
    const f = d === 'website' ? websiteFile : pdfFile
    if (!f || !upcoming) return out
    if (!locked && f.source === 'manual') out.push({ id: d + ':unlocked', text: 'The liturgy is not locked. Publish this file anyway.' })
    if (f.stale) out.push({ id: d + ':stale', text: 'The liturgy changed after this file was chosen. I checked that it still matches.' })
    if (d === 'digital' && f.file.pageCount !== EXPECTED_PAGES)
      out.push({ id: d + ':pages', text: `The PDF has ${f.file.pageCount} pages, not ${EXPECTED_PAGES}. I checked that it is complete.` })
    return out
  }

  async function run(picked: Destination[]) {
    if (!upcoming?.liturgy) return
    const results: Partial<Record<Destination, boolean>> = {}
    for (const d of picked) {
      const f = d === 'website' ? websiteFile : pdfFile
      if (!f) continue
      setJobs((j) => ({ ...j, [d]: { state: 'publishing', progress: 0, message: d === 'website' ? 'Updating website bulletin…' : 'Updating digital QR bulletin…' } }))
      try {
        await publish(
          {
            destination: d,
            serviceDate: upcoming.date,
            source: f.source,
            bulletinType: upcoming.bulletinType,
            liturgyVersion: upcoming.liturgy.version,
            file: f.file,
          },
          (p) => setJobs((j) => ({ ...j, [d]: { ...j[d], progress: p, message: p >= 0.999 ? 'Verifying publication…' : j[d].message } })),
        )
        results[d] = true
        setJobs((j) => ({ ...j, [d]: { state: 'published', progress: 1, message: 'Published and verified in Google Drive.' } }))
      } catch (e) {
        results[d] = false
        setJobs((j) => ({ ...j, [d]: { state: 'failed', progress: 0, message: (e as Error).message } }))
      }
    }
    await refresh()
    const ok = picked.filter((d) => results[d])
    if (ok.length === picked.length)
      notify(
        ok.length === 2
          ? 'Bulletin published successfully. The website bulletin and Digital QR Bulletin are updated; your links remain unchanged.'
          : `${DESTINATIONS[ok[0]].label} published. Its link remains unchanged.`,
      )
    else if (ok.length) notify(`${DESTINATIONS[ok[0]].label} published; ${DESTINATIONS[picked.find((d) => !results[d])!].label} failed. Retry it below.`, true)
    else notify('Nothing was published. See the details below and retry.', true)
  }

  const openConfirm = (picked: Destination[]) => setConfirm({ picked: new Set(picked), acks: new Set() })
  const pickedList = confirm ? (['website', 'digital'] as const).filter((d) => confirm.picked.has(d)) : []
  const needed = pickedList.flatMap(checksFor)
  const targetError = (d: Destination) => (targets && 'error' in targets ? targets.error : targets?.[d] && !targets[d].ok ? targets[d].error : undefined)
  const targetUrl = (d: Destination) => (targets && !('error' in targets) ? targets[d]?.url : undefined)
  const outOfSync = website && digital && website.service_date !== digital.service_date

  return (
    <div className="workspace misc-page min-h-dvh" data-module={entry.attr}>
      <Header module="misc" onSignOut={onSignOut} />
      <ModuleLoading
        state={entry.state}
        title={MODULE_COPY.misc.title}
        detail={upcoming === undefined ? 'Retrieving upcoming liturgy…' : 'Checking publication status…'}
        error={loadError}
        onRetry={() => setAttempt((n) => n + 1)}
      />
      <main className="mx-auto w-full max-w-6xl px-4 py-5 sm:px-6 sm:py-6">
        <header className="misc-head">
          <h2>Miscellaneous</h2>
          <p>Manage publishing tools and administrative utilities.</p>
        </header>

        <section aria-labelledby="publishing-heading" className="misc-section">
          <div className="misc-section-head">
            <div>
              <h3 id="publishing-heading">Bulletin Publishing</h3>
              <p>Manage the bulletin displayed on the ECC Manila website and Digital QR Bulletin.</p>
            </div>
            <button type="button" className={primaryButton} disabled={!ready.website || !ready.digital || busy} onClick={() => openConfirm(['website', 'digital'])}>
              <Send aria-hidden="true" size={16} /> Publish All
            </button>
          </div>

          {loadError && upcoming !== undefined && (
            <p role="alert" className="misc-banner is-error">
              <AlertTriangle aria-hidden="true" size={16} /> {loadError}{' '}
              <button type="button" onClick={() => void refresh()}>Retry</button>
            </p>
          )}
          {historyMissing && (
            <p role="note" className="misc-banner">
              <AlertTriangle aria-hidden="true" size={16} /> Publishing history is not set up in the database yet, so publishing is unavailable.
            </p>
          )}

          <UpcomingCard upcoming={upcoming ?? null} checkedAt={checkedAt} website={website} digital={digital} onRefresh={() => void refresh()} />

          {dropped && (
            <p role="note" className="misc-banner">
              <AlertTriangle aria-hidden="true" size={16} /> The upcoming Sunday changed, so the files prepared for the previous service were removed. Prepare the files for this Sunday.
            </p>
          )}
          {outOfSync && (
            <p role="note" className="misc-banner">
              <AlertTriangle aria-hidden="true" size={16} /> The website bulletin and Digital QR Bulletin are not synchronized. Website: {short(website.service_date)} · Digital: {short(digital.service_date)}.
            </p>
          )}

          <div className="misc-cards">
            {/* ECCM Website Bulletin */}
            <article className="misc-card" aria-labelledby="website-heading">
              <CardHead icon={<Globe size={18} aria-hidden="true" />} id="website-heading" title="ECCM Website Bulletin" format="PNG" note="Front page shown on ecc-manila.org" />
              <div className="misc-segment" role="radiogroup" aria-label="Website bulletin source">
                {(
                  [
                    ['generated', 'Generate from Liturgy Planning'],
                    ['manual', 'Upload Manually'],
                  ] as const
                ).map(([id, label]) => (
                  <button key={id} type="button" role="radio" aria-checked={source === id} onClick={() => setSource(id)}>
                    {label}
                  </button>
                ))}
              </div>

              {source === 'generated' ? (
                !upcoming ? (
                  <Empty text="No upcoming liturgy has been saved yet." />
                ) : upcoming.templateId === 'communion' ? (
                  <Empty text="The Communion Sunday bulletin template is not available yet. Upload the cover manually." />
                ) : !locked ? (
                  <Empty
                    warn
                    text={
                      upcoming.state === 'draft' && upcoming.liturgy
                        ? 'The liturgy was reopened for changes. Lock it again to generate the website bulletin.'
                        : 'The upcoming liturgy is still being prepared. Lock the liturgy to generate the website bulletin automatically.'
                    }
                  />
                ) : cover?.file ? (
                  <Preview blob={cover.file.blob} alt={`Generated front cover for ${formatServiceDate(upcoming.date)}`}>
                    <dl>
                      <dt>Source</dt>
                      <dd>Generated from the locked liturgy (version {version})</dd>
                      <dt>Image</dt>
                      <dd>
                        {Math.round(cover.file.width ?? 0)} × {Math.round(cover.file.height ?? 0)} px · {size(cover.file.size)}
                      </dd>
                    </dl>
                  </Preview>
                ) : cover?.error ? (
                  <>
                    <Empty warn text={`The cover could not be generated: ${cover.error} Try again, or switch to Upload Manually to publish a prepared image.`} />
                    <button type="button" className={secondaryButton + ' justify-self-start'} onClick={() => setGenAttempt((n) => n + 1)}>
                      <RefreshCw aria-hidden="true" size={15} /> Try again
                    </button>
                  </>
                ) : (
                  <div className="misc-preview">
                    <Skeleton label={cover?.stage ?? 'Preparing bulletin preview…'} className="misc-preview-image misc-preview-skeleton">
                      <Bar kind="block" h="100%" />
                    </Skeleton>
                    <p className="misc-stage" aria-hidden="true">
                      <Activity /> {cover?.stage ?? 'Preparing bulletin preview…'}
                    </p>
                  </div>
                )
              ) : manualPng && manualPng.date === date ? (
                <Preview blob={manualPng.file.blob} alt={`Uploaded cover: ${manualPng.file.name}`}>
                  <dl>
                    <dt>File</dt>
                    <dd className="truncate">{manualPng.file.name}</dd>
                    <dt>Image</dt>
                    <dd>
                      {manualPng.file.width} × {manualPng.file.height} px · {size(manualPng.file.size)}
                    </dd>
                  </dl>
                  {manualPng.file.width && manualPng.file.height && croppedOnWebsite(manualPng.file.width, manualPng.file.height) ? (
                    <p className="misc-note" role="note">
                      The website shows the bulletin in a US Letter (8.5 × 11) frame, so this image’s edges will be cropped there. Export it at 2550 × 3300 px, or use Generate from Liturgy.
                    </p>
                  ) : null}
                  <FileActions onRemove={() => setManualPng(null)} replace={<Replace accept="image/png" onFile={(f) => void choosePng(f)} />} />
                  {websiteFile?.stale && <Stale />}
                </Preview>
              ) : (
                <>
                  <Dropzone accept="image/png,.png" label="Upload the front-page PNG" hint="Drag it here or choose a file · PNG only" busy={preparing.png} onFile={(f) => void choosePng(f)} />
                  {!locked && upcoming && <p className="misc-note is-warn">The liturgy is not locked: publishing will ask you to confirm.</p>}
                </>
              )}
              {fileError.png && source === 'manual' && <p role="alert" className="misc-note is-error">{fileError.png}</p>}

              <PublishFooter
                destination="website"
                job={jobs.website}
                last={website}
                stale={!!website && !!upcoming?.liturgy && website.service_date === upcoming.date && website.liturgy_version !== version}
                targetError={targetError('website')}
                links={[
                  ['View Published Image', targetUrl('website')],
                  ['Visit Website', WEBSITE_URL],
                ]}
                disabled={!ready.website || busy || historyMissing}
                onPublish={() => openConfirm(['website'])}
              />
            </article>

            {/* Digital QR Bulletin */}
            <article className="misc-card" aria-labelledby="digital-heading">
              <CardHead icon={<QrCode size={18} aria-hidden="true" />} id="digital-heading" title="Digital QR Bulletin" format="PDF" note="Complete bulletin behind the printed QR code" />
              {pdf && pdf.date === date ? (
                <Preview blob={pdf.file.preview!} alt={`First page of ${pdf.file.name}`}>
                  <dl>
                    <dt>File</dt>
                    <dd className="truncate">{pdf.file.name}</dd>
                    <dt>Pages</dt>
                    <dd className={pdf.file.pageCount !== EXPECTED_PAGES ? 'is-warn' : ''}>
                      {pdf.file.pageCount}
                      {pdf.file.pageCount !== EXPECTED_PAGES && ` (usually ${EXPECTED_PAGES})`}
                    </dd>
                    <dt>Size</dt>
                    <dd>{size(pdf.file.size)}</dd>
                    <dt>For</dt>
                    <dd>{date && formatServiceDate(date)}</dd>
                  </dl>
                  <FileActions
                    open={pdf.file.blob}
                    onRemove={() => setPdf(null)}
                    replace={<Replace accept="application/pdf,.pdf" onFile={(f) => void choosePdf(f)} />}
                  />
                  {pdfFile?.stale && <Stale />}
                </Preview>
              ) : (
                <>
                  <Dropzone accept="application/pdf,.pdf" label="Upload Complete Bulletin" hint="Drag the PDF here or choose a file · PDF only" busy={preparing.pdf} onFile={(f) => void choosePdf(f)} />
                  <p className="misc-note">
                    {upcoming
                      ? `Upload the complete bulletin PDF to prepare the Digital QR Bulletin for ${formatServiceDate(upcoming.date)}.`
                      : 'Upload the complete bulletin PDF to prepare the Digital QR Bulletin for publication.'}
                  </p>
                </>
              )}
              {fileError.pdf && <p role="alert" className="misc-note is-error">{fileError.pdf}</p>}

              <PublishFooter
                destination="digital"
                job={jobs.digital}
                last={digital}
                stale={!!digital && !!upcoming?.liturgy && digital.service_date === upcoming.date && digital.liturgy_version !== version}
                targetError={targetError('digital')}
                links={[['View Digital Bulletin', targetUrl('digital')]]}
                disabled={!ready.digital || busy || historyMissing}
                onPublish={() => openConfirm(['digital'])}
              />
            </article>
          </div>

          <HistoryList rows={history ?? []} />
        </section>
      </main>

      <ConfirmDialog
        open={!!confirm}
        title="Publish Bulletin"
        width="max-w-lg"
        message="This will replace the existing bulletin files in Google Drive. The ECC Manila website link and printed Digital QR code will remain unchanged."
        confirmLabel="Publish Bulletin"
        confirmDisabled={!pickedList.length || needed.some((c) => !confirm?.acks.has(c.id))}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          const picked = pickedList
          setConfirm(null)
          void run(picked)
        }}
      >
        {confirm && upcoming && (
          <div className="misc-confirm">
            <dl>
              <dt>Service</dt>
              <dd>{formatServiceDate(upcoming.date)}</dd>
              <dt>Bulletin</dt>
              <dd>{upcoming.bulletinType}</dd>
              <dt>Liturgy</dt>
              <dd>{locked ? 'Locked' : 'Not locked'}</dd>
            </dl>
            <fieldset>
              <legend>Destinations</legend>
              {(['website', 'digital'] as const).map((d) => {
                const f = d === 'website' ? websiteFile : pdfFile
                return (
                  <label key={d} className={!f ? 'is-off' : ''}>
                    <input
                      type="checkbox"
                      disabled={!f}
                      checked={confirm.picked.has(d)}
                      onChange={(e) => {
                        const picked = new Set(confirm.picked)
                        if (e.target.checked) picked.add(d)
                        else picked.delete(d)
                        setConfirm({ ...confirm, picked })
                      }}
                    />
                    <span>
                      <strong>{DESTINATIONS[d].label}</strong>
                      <small>
                        {!f
                          ? 'Nothing prepared'
                          : d === 'website'
                            ? (f.source === 'generated' ? 'Generated from Liturgy Planning' : 'Uploaded manually') + ' · PNG · ' + size(f.file.size)
                            : `${f.file.name} · ${f.file.pageCount} pages · ${size(f.file.size)}`}
                      </small>
                    </span>
                  </label>
                )
              })}
            </fieldset>
            {confirm.picked.has('website') && websiteFile && <ThumbFrom blob={websiteFile.file.blob} />}
            {needed.length > 0 && (
              <fieldset className="misc-acks">
                <legend>Before publishing</legend>
                {needed.map((c) => (
                  <label key={c.id}>
                    <input
                      type="checkbox"
                      checked={confirm.acks.has(c.id)}
                      onChange={(e) => {
                        const acks = new Set(confirm.acks)
                        if (e.target.checked) acks.add(c.id)
                        else acks.delete(c.id)
                        setConfirm({ ...confirm, acks })
                      }}
                    />
                    <span>{c.text}</span>
                  </label>
                ))}
              </fieldset>
            )}
          </div>
        )}
      </ConfirmDialog>
      <Toast message={toast?.message ?? null} tone={toast?.tone} />
    </div>
  )
}

function UpcomingCard({ upcoming, checkedAt, website, digital, onRefresh }: {
  upcoming: Upcoming | null
  checkedAt: string | null
  website: PublicationRow | null
  digital: PublicationRow | null
  onRefresh: () => void
}) {
  if (!upcoming)
    return (
      <div className="misc-upcoming is-empty">
        <CalendarDays aria-hidden="true" size={20} />
        <div>
          <strong>No upcoming liturgy has been saved yet.</strong>
          <span>Plan and lock the coming Sunday in Liturgy Planning; the bulletin is prepared from it.</span>
        </div>
        <button type="button" className={secondaryButton} onClick={() => navigate('planning')}>
          Open Liturgy Planning <ChevronRight aria-hidden="true" size={15} />
        </button>
      </div>
    )
  const v = upcoming.liturgy?.version
  const changed = [website, digital].some((r) => r && r.service_date === upcoming.date && v !== undefined && r.liturgy_version !== v)
  const pill =
    upcoming.state === 'unsaved' ? (['No saved liturgy', 'is-muted'] as const) : upcoming.state === 'draft' ? (['Draft', 'is-warn'] as const) : (['Locked', 'is-ok'] as const)
  return (
    <div className="misc-upcoming">
      <div className="misc-upcoming-date">
        <span>Upcoming Sunday</span>
        <strong>{formatServiceDate(upcoming.date)}</strong>
        <div className="misc-pills">
          <span className={'misc-pill ' + pill[1]}>{pill[0]}</span>
          <span className="misc-pill">{upcoming.bulletinType}</span>
          {changed && <span className="misc-pill is-warn">Updated since publication</span>}
        </div>
      </div>
      <dl className="misc-facts">
        <dt>Last saved</dt>
        <dd>{when(upcoming.liturgy?.updatedAt)}</dd>
        <dt>Locked</dt>
        <dd>{upcoming.state === 'locked' ? when(upcoming.draft?.finalizedAt ?? upcoming.liturgy?.updatedAt) : '—'}</dd>
        <dt>Last modified</dt>
        <dd>{when(upcoming.draft?.updatedAt ?? upcoming.liturgy?.updatedAt)}</dd>
        <dt>Liturgy Planning</dt>
        <dd>
          In sync · checked {when(checkedAt)}
          <button type="button" className="misc-icon-btn" aria-label="Check again" title="Check again" onClick={onRefresh}>
            <RefreshCw aria-hidden="true" size={14} />
          </button>
        </dd>
      </dl>
      <button type="button" className={secondaryButton} onClick={() => navigate('planning', '?date=' + upcoming.date)}>
        Open Liturgy Planning <ChevronRight aria-hidden="true" size={15} />
      </button>
    </div>
  )
}

function CardHead({ icon, id, title, format, note }: { icon: ReactNode; id: string; title: string; format: string; note: string }) {
  return (
    <header className="misc-card-head">
      <span className="misc-card-icon">{icon}</span>
      <div>
        <h4 id={id}>{title}</h4>
        <p>{note}</p>
      </div>
      <span className="misc-format">{format}</span>
    </header>
  )
}

function Empty({ text, warn }: { text: string; warn?: boolean }) {
  return (
    <div className={'misc-empty' + (warn ? ' is-warn' : '')}>
      {warn ? <AlertTriangle aria-hidden="true" size={18} /> : <ImageIcon aria-hidden="true" size={18} />}
      <p>{text}</p>
    </div>
  )
}

function Preview({ blob, alt, children }: { blob: Blob; alt: string; children: ReactNode }) {
  const img = useBlobSrc<HTMLImageElement>(blob)
  return (
    <div className="misc-preview">
      <div className="misc-preview-image">
        <img ref={img} alt={alt} />
      </div>
      <div className="misc-preview-meta">{children}</div>
    </div>
  )
}

function ThumbFrom({ blob }: { blob: Blob }) {
  const img = useBlobSrc<HTMLImageElement>(blob)
  return <img ref={img} className="misc-confirm-thumb" alt="Website bulletin to publish" />
}

function FileActions({ open, replace, onRemove }: { open?: Blob; replace: ReactNode; onRemove: () => void }) {
  const link = useBlobSrc<HTMLAnchorElement>(open)
  return (
    <div className="misc-file-actions">
      {open && (
        <a ref={link} target="_blank" rel="noreferrer" className="misc-link">
          <FileText aria-hidden="true" size={14} /> Open complete PDF
        </a>
      )}
      {replace}
      <button type="button" className="misc-link" onClick={onRemove}>
        <Trash2 aria-hidden="true" size={14} /> Remove
      </button>
    </div>
  )
}

function Replace({ accept, onFile }: { accept: string; onFile: (f: File) => void }) {
  return (
    <label className="misc-link">
      <RefreshCw aria-hidden="true" size={14} /> Replace
      <input
        type="file"
        accept={accept}
        className="sr-only"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) onFile(f)
        }}
      />
    </label>
  )
}

function Stale() {
  return (
    <p className="misc-note is-warn">
      <AlertTriangle aria-hidden="true" size={14} /> The liturgy changed after this file was chosen. Replace it, or confirm it still matches when publishing.
    </p>
  )
}

function PublishFooter({ destination, job, last, stale, targetError, links, disabled, onPublish }: {
  destination: Destination
  job: Job
  last: PublicationRow | null
  stale: boolean
  targetError?: string
  links: [string, string | undefined][]
  disabled: boolean
  onPublish: () => void
}) {
  return (
    <footer className="misc-card-foot">
      {targetError && (
        <p role="alert" className="misc-note is-error">
          {targetError}
        </p>
      )}
      <dl className="misc-facts">
        <dt>Published</dt>
        <dd>{last ? `${short(last.service_date)} · ${when(last.completed_at)}` : 'Not yet from this app'}</dd>
      </dl>
      {stale && <p className="misc-note is-warn">The liturgy changed after this was published.</p>}
      {job.state !== 'idle' && (
        <div className={'misc-job is-' + job.state} role="status">
          {job.state === 'publishing' ? <Activity /> : job.state === 'published' ? <Check size={15} aria-hidden="true" /> : <X size={15} aria-hidden="true" />}
          <span>{job.message}</span>
          {job.state === 'publishing' && (
            <span className="misc-progress" aria-hidden="true">
              <i style={{ transform: `scaleX(${Math.max(0.04, job.progress)})` }} />
            </span>
          )}
        </div>
      )}
      <div className="misc-actions">
        {links.map(([label, href]) =>
          href ? (
            <a key={label} className="misc-link" href={href} target="_blank" rel="noreferrer">
              <ExternalLink aria-hidden="true" size={14} /> {label}
            </a>
          ) : null,
        )}
        <button type="button" className={primaryButton + ' misc-publish'} disabled={disabled} onClick={onPublish}>
          {job.state === 'failed' ? 'Retry' : 'Publish'} {destination === 'website' ? 'Website' : 'Digital'}
        </button>
      </div>
    </footer>
  )
}

function HistoryList({ rows }: { rows: PublicationRow[] }) {
  const shown = rows.filter((r) => r.status !== 'publishing').slice(0, 12)
  return (
    <details className="misc-history">
      <summary>
        <History aria-hidden="true" size={16} /> Publication History <span>{shown.length ? `${shown.length} recent` : 'None yet'}</span>
      </summary>
      {shown.length ? (
        <ul>
          {shown.map((r) => (
            <li key={r.id}>
              <span className={'misc-dot is-' + r.status} aria-hidden="true" />
              <div>
                <strong>
                  {DESTINATIONS[r.destination].label} · {short(r.service_date)}
                </strong>
                <span>
                  {when(r.completed_at ?? r.started_at)} · {r.source === 'generated' ? 'Generated' : 'Uploaded'} ·{' '}
                  {r.status === 'published' ? 'Published' : 'Failed' + (r.error ? ': ' + r.error : '')}
                </span>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="misc-note">Publications made from this app will be listed here.</p>
      )}
    </details>
  )
}
