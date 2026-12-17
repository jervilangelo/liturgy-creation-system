import { useEffect, useMemo, useState } from 'react'
import { ExternalLink, FileDown, FileMusic, FolderSync, Music2, RefreshCw, Upload } from 'lucide-react'
import { displaySongTitle } from '../../../shared/songs'
import {
  MAX_CHORD_PDF,
  chordKey,
  driveFileUrl,
  groupSheets,
  libraryCounts,
  resolveSheet,
  sameSheet,
  sheetVersion,
  type ChordFile,
  type ChordSheet,
  type MatchTier,
} from '../../../shared/chords'
import type { Database } from '../../types/database'
import { useSongLibrary } from '../../hooks/useSongLibrary'
import { useChordLibrary } from '../../hooks/useChordLibrary'
import { supabase } from '../../lib/supabase'
import { liturgyRepository } from '../../services/liturgyRepository'
import { ChordApiError, fetchChordBlob, uploadChordPdf } from '../../services/chordLibrary'
import { chordsFileName, mergeChords, prepareChords, type ChordJob, type Prepared } from '../../services/chordMerge'
import { download, orderedSongs } from '../../utils/worship'
import { primaryButton, secondaryButton } from '../ActionButtons'
import { ConfirmDialog } from '../ConfirmDialog'
import { bucket, loadPdf } from './pdf'
import { SheetViewer } from './SheetViewer'
import { Bar, Skeleton } from '../Skeleton'
import { ChordPicker } from './ChordPicker'

const db = supabase!
type Song = ReturnType<typeof orderedSongs>[number]
type Link = Database['public']['Tables']['chord_sheets']['Row']
type View =
  | { kind: 'sheet'; sheet: ChordSheet; tier: MatchTier; options: ChordSheet[] }
  | { kind: 'legacy'; sheet: ChordSheet; path: string }
  | { kind: 'missing' | 'loading' | 'unavailable' }

const clock = new Intl.DateTimeFormat('en-PH', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' })
const day = new Intl.DateTimeFormat('en-PH', { month: 'short', day: 'numeric', timeZone: 'Asia/Manila' })
function when(iso: string | null) {
  if (!iso) return ''
  const d = new Date(iso)
  return (day.format(d) === day.format(new Date()) ? '' : day.format(d) + ', ') + clock.format(d)
}

/** A remembered sheet shown from its saved details while Drive cannot be listed. */
function savedSheet(link: Link, title: string): ChordSheet {
  const time = link.file_modified_at ?? link.updated_at
  const mimeType = link.mime_type ?? 'application/pdf'
  const file: ChordFile = { id: link.drive_file_id!, name: link.file_name ?? title, mimeType, createdTime: time, modifiedTime: time, size: null, folder: '' }
  return { id: file.id, name: file.name, kind: mimeType === 'application/pdf' ? 'pdf' : 'image', files: [file], modifiedTime: time, folder: '' }
}

/** PDFs saved in the app before chord sheets moved to Google Drive. */
const legacySheet = (path: string, link: Link, title: string): ChordSheet => {
  const file: ChordFile = { id: path, name: title, mimeType: 'application/pdf', createdTime: link.updated_at, modifiedTime: link.updated_at, size: null, folder: '' }
  return { id: path, name: title, kind: 'pdf', files: [file], modifiedTime: link.updated_at, folder: '' }
}
async function loadLegacy(file: ChordFile) {
  const { data } = (await bucket?.download(file.id)) ?? {}
  if (!data) throw new Error('Could not open this PDF.')
  return data
}

async function pdfProblem(file: File): Promise<string | null> {
  if (!file.size || file.size > MAX_CHORD_PDF || (await file.slice(0, 5).text()) !== '%PDF-') return 'Choose a PDF up to 15 MB.'
  try {
    const pdf = await loadPdf(file)
    try {
      await pdf.getPage(1)
    } finally {
      await pdf.loadingTask.destroy()
    }
  } catch {
    return 'Choose a readable PDF without a password.'
  }
  return null
}

function AddChord({ label, className, disabled, onFile }: { label: string; className: string; disabled: boolean; onFile: (f: File) => void }) {
  return (
    <label className={className + ' cursor-pointer has-[:focus-visible]:outline-2' + (disabled ? ' pointer-events-none opacity-50' : '')}>
      <Upload size={16} aria-hidden="true" />
      {label}
      <input
        type="file"
        accept="application/pdf,.pdf"
        className="sr-only"
        disabled={disabled}
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) onFile(file)
        }}
      />
    </label>
  )
}

export function Weekly({ date, notify, onReady }: {
  date: string
  notify: (message: string, error?: boolean) => void
  /** Called once the service's songs (or the error) are on screen. */
  onReady?: () => void
}) {
  const library = useSongLibrary()
  const chords = useChordLibrary()
  const [songs, setSongs] = useState<Song[]>()
  const [selectedIndex, select] = useState(0)
  const [links, setLinks] = useState<Record<string, Link>>({})
  const [failure, setFailure] = useState('')
  const [attempt, retry] = useState(0)
  const shown = !!songs || !!failure
  useEffect(() => {
    if (shown) onReady?.()
  }, [shown, onReady])
  const [upload, setUpload] = useState<{ key: string; progress: number } | null>(null)
  const [replacement, setReplacement] = useState<{ file: File; song: Song; target: string | null; name: string } | null>(null)
  const [picking, setPicking] = useState(false)
  const [bundle, setBundle] = useState<{ done: number; total: number } | null>(null)
  const [bundleCheck, setBundleCheck] = useState<
    { kind: 'missing'; jobs: ChordJob[]; missing: string[] } | { kind: 'failed'; jobs: ChordJob[]; prepared: Prepared[] } | null
  >(null)

  // The saved liturgy's songs, in order of worship, kept current with Liturgy Planning.
  useEffect(() => {
    let sequence = 0
    async function refresh() {
      const seq = ++sequence
      try {
        const saved = await liturgyRepository.get(date)
        if (seq !== sequence) return
        setSongs(saved ? orderedSongs(saved) : [])
        setFailure('')
      } catch {
        if (seq === sequence) setFailure('Could not retrieve the saved liturgy.')
      }
    }
    async function refreshLinks() {
      const { data, error } = await db.from('chord_sheets').select('*')
      if (!error) setLinks(Object.fromEntries(data.map((r) => [r.song_key, r])))
    }
    void refresh()
    void refreshLinks()
    const channel = db
      .channel('weekly-' + date)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'liturgies', filter: 'service_date=eq.' + date }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chord_sheets' }, refreshLinks)
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          void refresh()
          void refreshLinks()
        }
      })
    window.addEventListener('focus', refresh)
    return () => {
      sequence++
      void db.removeChannel(channel)
      window.removeEventListener('focus', refresh)
    }
  }, [date, attempt])

  const view = (song: Song): View => {
    const link = links[song.key]
    const saved = link?.drive_file_id ? { file: link.drive_file_id, single: link.single_file } : null
    if (chords.index) {
      const found = resolveSheet(chords.index, song.title, saved)
      if (found) return { kind: 'sheet', ...found }
      // While Drive can't be read, trust the remembered file rather than call it missing.
      if (saved && chords.status !== 'live') return { kind: 'sheet', sheet: savedSheet(link, song.title), tier: 'linked', options: [] }
    } else if (saved) return { kind: 'sheet', sheet: savedSheet(link, song.title), tier: 'linked', options: [] }
    if (link?.object_path && !link.drive_file_id)
      return { kind: 'legacy', path: link.object_path, sheet: legacySheet(link.object_path, link, song.title) }
    if (chords.index) return { kind: 'missing' }
    return { kind: chords.status === 'error' ? 'unavailable' : 'loading' }
  }

  const counts = useMemo(
    () =>
      chords.index && library.songs.length
        ? libraryCounts(
            chords.index,
            library.songs.map((s) => s.title),
            Object.values(links).flatMap((l) => (l.drive_file_id ? [l.drive_file_id] : [])),
          )
        : null,
    [chords.index, library.songs, links],
  )

  async function remember(song: Song, sheet: ChordSheet, by: 'upload' | 'choice') {
    const first = sheet.files[0]
    const { error } = await db.rpc('link_chord_sheet', {
      p_song: song.key,
      p_file: sheet.id,
      p_name: first.name,
      p_url: driveFileUrl(sheet.id),
      p_mime: first.mimeType,
      p_modified: sheet.modifiedTime,
      p_single: !!sheet.single,
      p_linked_by: by,
    })
    if (error) throw error
    setLinks((l) => ({
      ...l,
      [song.key]: {
        song_key: song.key,
        object_path: null,
        drive_file_id: sheet.id,
        file_name: first.name,
        file_url: driveFileUrl(sheet.id),
        mime_type: first.mimeType,
        file_modified_at: sheet.modifiedTime,
        single_file: !!sheet.single,
        linked_by: by,
        updated_at: new Date().toISOString(),
      },
    }))
  }

  async function send(file: Blob, song: Song, target: string | null, legacyPath?: string) {
    setReplacement(null)
    if (upload) return
    if (file instanceof File) {
      const problem = await pdfProblem(file)
      if (problem) return notify(problem, true)
    }
    setUpload({ key: song.key, progress: 0 })
    try {
      const saved = await uploadChordPdf(file, song.title, target, (progress) => setUpload({ key: song.key, progress }))
      chords.put(saved)
      try {
        await remember(song, groupSheets([saved])[0], 'upload')
        if (legacyPath) void bucket?.remove([legacyPath])
      } catch {
        // The file is named after the song, so it is still found by name.
      }
      notify(target ? 'Chord sheet replaced in Google Drive.' : 'Chord sheet added to Google Drive.')
    } catch (error) {
      if (error instanceof ChordApiError && error.status === 409 && error.file) {
        chords.put(error.file)
        notify('A PDF with this title is already in Google Drive. Showing it now.', true)
      } else notify((error as Error).message || 'Upload failed. Retry.', true)
    } finally {
      setUpload(null)
    }
  }

  /** The selected sheet of every song in setlist order; a sheet used twice is included once. */
  function setlist() {
    const jobs: ChordJob[] = []
    const missing: string[] = []
    const seen = new Set<string>()
    for (const song of songs ?? []) {
      const v = view(song)
      const title = displaySongTitle(song.title)
      if (v.kind === 'sheet' || v.kind === 'legacy') {
        const id = sheetVersion(v.sheet)
        if (seen.has(id)) continue
        seen.add(id)
        jobs.push({ title, sheet: v.sheet, load: v.kind === 'legacy' ? loadLegacy : fetchChordBlob })
      } else if (!missing.includes(title)) missing.push(title)
    }
    return { jobs, missing }
  }

  async function saveBundle(prepared: Prepared[]) {
    setBundleCheck(null)
    try {
      download(await mergeChords(prepared), chordsFileName(date))
      notify('Chord PDFs downloaded.')
    } catch {
      notify('Could not combine the chord PDFs. Retry.', true)
    }
  }

  async function runBundle(jobs: ChordJob[]) {
    if (bundle) return
    setBundleCheck(null)
    setBundle({ done: 0, total: jobs.length })
    try {
      const prepared = await prepareChords(jobs, (done) => setBundle({ done, total: jobs.length }))
      // Failures are never dropped silently: retry, or choose to continue without them.
      if (prepared.some((p) => 'error' in p)) setBundleCheck({ kind: 'failed', jobs, prepared })
      else await saveBundle(prepared)
    } finally {
      setBundle(null)
    }
  }

  function downloadAll() {
    const { jobs, missing } = setlist()
    if (!jobs.length || bundle) return
    if (missing.length) setBundleCheck({ kind: 'missing', jobs, missing })
    else void runBundle(jobs)
  }

  async function sync() {
    const ok = await chords.refresh(true)
    notify(ok ? 'Chord library synced.' : (chords.error ?? 'Google Drive could not be reached.'), !ok)
  }

  const selected = songs?.[selectedIndex] ?? songs?.[0]
  const current = selected && view(selected)
  const title = selected ? displaySongTitle(selected.title) : ''
  const uploading = !!upload
  const mine = upload && selected && upload.key === selected.key ? upload : null
  const driveDown = chords.status === 'error' || chords.status === 'cached'

  function choose(file: File) {
    if (!selected || !current) return
    if (current.kind === 'sheet') {
      const { sheet, tier, options } = current
      // Update the matched PDF in place; otherwise add a new PDF named after the song.
      const target =
        sheet.kind === 'pdf' && sheet.files.length === 1 && tier !== 'close'
          ? sheet.id
          : (options.find((o) => o.kind === 'pdf' && o.files.length === 1 && chordKey(o.name) === chordKey(title))?.id ?? null)
      setReplacement({ file, song: selected, target, name: sheet.name })
    } else void send(file, selected, null, current.kind === 'legacy' ? current.path : undefined)
  }

  const status = chords.refreshing && !chords.listedAt
    ? 'Reading chord library…'
    : chords.status === 'error'
      ? 'Chord library unavailable'
      : chords.status === 'cached'
        ? `Drive unavailable · synced ${when(chords.listedAt)}`
        : `Synced ${when(chords.listedAt)}`

  return (
    <>
      {failure && (
        <p role="alert" className="mb-3 text-danger">
          {failure}{' '}
          <button className="underline" onClick={() => retry((n) => n + 1)}>
            Retry
          </button>
        </p>
      )}
      {!songs ? (
        !failure && (
          <Skeleton label="Loading weekly worship…" className="worship-grid weekly" style={{ gap: 'var(--gutter)' }}>
            <section className="music-card bg-surface">
              <div className="music-bar">
                <Bar kind="title" w="38%" />
              </div>
              {Array.from({ length: 6 }, (_, i) => (
                <div key={i} className="song-skeleton">
                  <Bar w={14} />
                  <div>
                    <Bar w="30%" h={9} />
                    <Bar w={`${64 - (i % 3) * 14}%`} />
                  </div>
                </div>
              ))}
            </section>
            <section className="music-card music-side bg-surface">
              <div className="music-bar">
                <Bar kind="title" w="44%" />
              </div>
              <div className="pdf-scroll">
                <span className="pdf-page-skeleton">
                  <Bar kind="block" h="100%" />
                </span>
              </div>
            </section>
          </Skeleton>
        )
      ) : !selected || !current ? (
        <section className="music-card bg-surface music-empty">
          <Music2 />
          <h2>No songs scheduled</h2>
          <p>Save the liturgy for this Sunday in Liturgy Planning to see its songs here.</p>
        </section>
      ) : (
        <div className="worship-grid weekly">
          <section className="music-card bg-surface">
            <div className="music-bar">
              <h2>
                Order of worship <span className="music-count">{songs.length} songs</span>
              </h2>
              <button
                className={secondaryButton + ' chord-bundle'}
                onClick={downloadAll}
                disabled={!!bundle || !songs.some((s) => ['sheet', 'legacy'].includes(view(s).kind))}
                aria-live="polite"
              >
                <FileDown size={16} aria-hidden="true" className={bundle ? 'chord-pulse' : ''} />
                {bundle ? `Preparing chord PDFs… ${bundle.done} of ${bundle.total}` : 'Download All Chords'}
              </button>
            </div>
            <ol>
              {songs.map((s, i) => {
                const has = view(s).kind === 'sheet' || view(s).kind === 'legacy'
                return (
                  <li key={i} className="music-song">
                    <button aria-pressed={selected === s} onClick={() => select(i)}>
                      <span>{i + 1}</span>
                      <span>
                        <small>{s.role}</small>
                        {displaySongTitle(s.title)}
                      </span>
                      {has && <FileMusic aria-label="Chord sheet available" size={18} />}
                    </button>
                    {library
                      .find(s.title)
                      ?.links.filter((l) => l.label === 'Listen' || l.label === 'Chords')
                      .map((l) => (
                        <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer">
                          {l.label}
                          <ExternalLink size={12} />
                        </a>
                      ))}
                  </li>
                )
              })}
            </ol>
            <div className="music-bar chord-sync">
              <p className="chord-status" data-tone={driveDown ? 'warn' : chords.status} role="status">
                <span className="chord-dot" aria-hidden="true" />
                <span>
                  {status}
                  {counts && (
                    <small>
                      {counts.detected} sheets · {counts.matched} matched · {counts.unmatched} unmatched
                    </small>
                  )}
                </span>
              </p>
              <button className={secondaryButton} onClick={() => void sync()} disabled={chords.refreshing}>
                <RefreshCw size={16} aria-hidden="true" className={chords.refreshing ? 'chord-spin' : ''} />
                {chords.refreshing ? 'Syncing…' : 'Sync'}
              </button>
            </div>
          </section>
          <section className="music-card music-side bg-surface" aria-label="Chord sheet">
            <div className="music-bar chord-head">
              <div className="chord-title">
                <h2>{title}</h2>
                {current.kind === 'sheet' && (
                  <p>
                    {current.tier === 'close' && <span className="chord-badge">Approximate match</span>}
                    {current.tier === 'linked' && links[selected.key]?.linked_by === 'choice' && <span className="chord-badge">Chosen</span>}
                    <span>
                      {current.sheet.name}
                      {current.sheet.files.length > 1 && ` · ${current.sheet.files.length} files`}
                    </span>
                  </p>
                )}
                {current.kind === 'legacy' && <p>Saved in the app, not yet in Google Drive</p>}
              </div>
              <div className="chord-actions">
                {current.kind === 'sheet' && chords.index && (
                  <button className={secondaryButton} onClick={() => setPicking(true)} disabled={uploading}>
                    {current.options.length > 1 ? `${current.options.length} options` : 'Change'}
                  </button>
                )}
                {current.kind === 'legacy' && (
                  <button
                    className={secondaryButton}
                    disabled={uploading || driveDown}
                    onClick={() => void loadLegacy(current.sheet.files[0]).then((b) => send(b, selected, null, current.path), () => notify('Could not read the saved PDF.', true))}
                  >
                    <FolderSync size={16} aria-hidden="true" />
                    Move to Drive
                  </button>
                )}
                {(current.kind === 'sheet' || current.kind === 'legacy') && (
                  <AddChord label={mine ? 'Uploading…' : 'Replace'} className={secondaryButton} disabled={uploading || driveDown} onFile={choose} />
                )}
              </div>
            </div>
            {mine && (
              <div className="chord-progress" role="status">
                <progress max={1} value={mine.progress} aria-label="Upload progress" />
                <span>{mine.progress >= 1 ? 'Finishing…' : `Uploading to Google Drive · ${Math.round(mine.progress * 100)}%`}</span>
              </div>
            )}
            {current.kind === 'sheet' ? (
              <SheetViewer
                key={sheetVersion(current.sheet)}
                sheet={current.sheet}
                title={title}
                load={fetchChordBlob}
              />
            ) : current.kind === 'legacy' ? (
              <SheetViewer key={current.path} sheet={current.sheet} title={title} load={loadLegacy} inDrive={false} />
            ) : current.kind === 'loading' ? (
              <div className="pdf-scroll">
                <Skeleton label="Reading the chord library…" className="pdf-page-skeleton">
                <Bar kind="block" h="100%" />
              </Skeleton>
              </div>
            ) : current.kind === 'unavailable' ? (
              <div className="music-empty">
                <FileMusic />
                <h2>Chord library unavailable</h2>
                <p>{chords.error ?? 'Google Drive could not be reached.'}</p>
                <button className={secondaryButton} onClick={() => void sync()} disabled={chords.refreshing}>
                  Retry
                </button>
              </div>
            ) : (
              <div className="music-empty">
                <FileMusic />
                <h2>No chord sheet available.</h2>
                {chords.status === 'cached' && <p>Google Drive could not be reached. Library as of {when(chords.listedAt)}.</p>}
                {!mine && (
                  <div className="chord-empty-actions">
                    <AddChord label="Add Chord" className={primaryButton} disabled={uploading || driveDown} onFile={choose} />
                    {chords.index && (
                      <button className={secondaryButton} onClick={() => setPicking(true)} disabled={uploading}>
                        Choose from library
                      </button>
                    )}
                  </div>
                )}
                <p className="chord-hint">PDF up to 15 MB, saved to Google Drive as “{title}.pdf”.</p>
              </div>
            )}
          </section>
        </div>
      )}
      {selected && chords.index && current && (
        <ChordPicker
          open={picking}
          song={title}
          index={chords.index}
          suggested={current.kind === 'sheet' ? current.options : []}
          current={current.kind === 'sheet' ? current.sheet : undefined}
          onClose={() => setPicking(false)}
          onPick={(sheet) => {
            setPicking(false)
            if (current.kind === 'sheet' && sameSheet(sheet, current.sheet) && current.tier === 'linked') return
            remember(selected, sheet, 'choice').then(
              () => notify('Chord sheet saved for every service with this song.'),
              () => notify('Could not save this choice. Retry.', true),
            )
          }}
        />
      )}
      <ConfirmDialog
        open={bundleCheck?.kind === 'missing'}
        title="Some songs have no chord sheet"
        message={
          bundleCheck?.kind === 'missing'
            ? `${bundleCheck.jobs.length} ${bundleCheck.jobs.length === 1 ? 'song has' : 'songs have'} a chord PDF. ${bundleCheck.missing.length} ${bundleCheck.missing.length === 1 ? 'does' : 'do'} not:`
            : ''
        }
        confirmLabel="Download Available Chords"
        onCancel={() => setBundleCheck(null)}
        onConfirm={() => bundleCheck && void runBundle(bundleCheck.jobs)}
      >
        {bundleCheck?.kind === 'missing' && (
          <ul className="chord-missing">
            {bundleCheck.missing.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        )}
      </ConfirmDialog>
      {bundleCheck?.kind === 'failed' &&
        (() => {
          const failed = bundleCheck.prepared.filter((p) => 'error' in p)
          const ready = bundleCheck.prepared.length - failed.length
          return (
            <ConfirmDialog
              open
              title="Some chord PDFs could not be added"
              message={
                ready
                  ? `${ready} of ${bundleCheck.prepared.length} chord PDFs are ready. Retry, or download without these:`
                  : 'None of the chord PDFs could be retrieved:'
              }
              confirmLabel={ready ? `Download ${ready} Available` : 'Retry'}
              onCancel={() => setBundleCheck(null)}
              onConfirm={() => void (ready ? saveBundle(bundleCheck.prepared) : runBundle(bundleCheck.jobs))}
            >
              <ul className="chord-missing">
                {failed.map((p) => (
                  <li key={p.title}>
                    {p.title}
                    <small>{'error' in p && p.error}</small>
                  </li>
                ))}
              </ul>
              {ready > 0 && (
                <button type="button" className="mt-3 text-sm font-medium underline" onClick={() => void runBundle(bundleCheck.jobs)}>
                  Retry
                </button>
              )}
            </ConfirmDialog>
          )
        })()}
      <ConfirmDialog
        open={!!replacement}
        title="Replace chord sheet?"
        message={
          replacement?.target
            ? `“${replacement.name}” is updated in Google Drive for every service using this song. Drive keeps the previous version.`
            : `The new PDF is added to the chord folder and used for every service with this song. “${replacement?.name ?? ''}” stays in Google Drive.`
        }
        confirmLabel="Replace"
        onCancel={() => setReplacement(null)}
        onConfirm={() => {
          if (replacement) void send(replacement.file, replacement.song, replacement.target)
        }}
      />
    </>
  )
}
