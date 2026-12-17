import { useEffect, useState } from 'react'
import { FileMusic, Upload, ExternalLink, Music2 } from 'lucide-react'
import { displaySongTitle } from '../../../shared/songs'
import { useSongLibrary } from '../../hooks/useSongLibrary'
import { supabase } from '../../lib/supabase'
import { liturgyRepository } from '../../services/liturgyRepository'
import { orderedSongs } from '../../utils/worship'
import { secondaryButton } from '../ActionButtons'
import { bucket, loadPdf } from './pdf'
import { PdfViewer } from './PdfViewer'
import { ConfirmDialog } from '../ConfirmDialog'

const db = supabase!
type Songs = ReturnType<typeof orderedSongs>
export function Weekly({ date, notify }: { date: string; notify: (message: string, error?: boolean) => void }) {
  const library = useSongLibrary()
  const [songs, setSongs] = useState<Songs>()
  const [index, select] = useState(0)
  const [refs, setRefs] = useState<Record<string, string>>({})
  const [failure, setFailure] = useState('')
  const [attempt, retry] = useState(0)
  const [busy, setBusy] = useState(false)
  const [replacement, setReplacement] = useState<{ file: File; key: string; path: string } | null>(null)
  useEffect(() => {
    let sequence = 0
    async function refresh() {
      const seq = ++sequence
      try {
        const saved = await liturgyRepository.get(date)
        if (seq !== sequence) return
        const next = saved ? orderedSongs(saved) : []
        if (!next.length) {
          setSongs([])
          setFailure('')
          return
        }
        const { data, error } = await db
          .from('chord_sheets')
          .select('song_key,object_path')
          .in(
            'song_key',
            next.map((s) => s.key),
          )
        if (seq !== sequence) return
        setSongs(next)
        if (error) {
          setRefs({})
          setFailure('Could not retrieve chord sheets.')
          return
        }
        setFailure('')
        setRefs(Object.fromEntries(data.map((r) => [r.song_key, r.object_path])))
      } catch {
        if (seq === sequence) setFailure('Could not retrieve the saved liturgy.')
      }
    }
    void refresh()
    const channel = db
      .channel('weekly-' + date)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'liturgies', filter: 'service_date=eq.' + date },
        refresh,
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chord_sheets' }, refresh)
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') void refresh()
      })
    window.addEventListener('focus', refresh)
    return () => {
      sequence++
      void db.removeChannel(channel)
      window.removeEventListener('focus', refresh)
    }
  }, [date, attempt])
  async function upload(file: File, key: string, previous: string | null) {
    setReplacement(null)
    setBusy(true)
    try {
      if (!file.size || file.size > 15 * 1024 * 1024 || (await file.slice(0, 5).text()) !== '%PDF-') {
        notify('Choose a PDF up to 15 MB.', true)
        return
      }
      try {
        const pdf = await loadPdf(file)
        try {
          await pdf.getPage(1)
        } finally {
          await pdf.loadingTask.destroy()
        }
      } catch {
        notify('Choose a readable PDF without a password.', true)
        return
      }
      const path = crypto.randomUUID() + '.pdf'
      const { error } = await bucket!.upload(path, file, { contentType: 'application/pdf' })
      if (error) throw error
      const attached = await db.rpc('attach_chord_sheet', { p_song: key, p_path: path, p_previous: previous })
      if (attached.error) {
        await bucket!.remove([path])
        retry((n) => n + 1)
        throw attached.error
      }
      setRefs((r) => ({ ...r, [key]: path }))
      if (previous) void bucket!.remove([previous])
      notify('Chord sheet saved.')
    } catch {
      notify('Upload could not be confirmed. Check the current sheet and retry.', true)
    } finally {
      setBusy(false)
    }
  }
  const selected = songs?.[index] ?? songs?.[0]
  const path = selected && Object.hasOwn(refs, selected.key) ? refs[selected.key] : undefined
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
        !failure && <p role="status">Loading weekly worship…</p>
      ) : !selected ? (
        <section className="music-card bg-surface music-empty">
          <Music2 />
          <h2>No songs scheduled</h2>
          <p>Save the liturgy for this Sunday in Liturgy Planning to see its songs here.</p>
        </section>
      ) : (
        <div className="worship-grid weekly">
          <section className="music-card bg-surface">
            <div className="music-bar">
              <h2>Order of worship</h2>
              <span className="text-muted">{songs.length} songs</span>
            </div>
            <ol>
              {songs.map((s, i) => (
                <li key={i} className="music-song">
                  <button aria-pressed={selected === s} onClick={() => select(i)}>
                    <span>{i + 1}</span>
                    <span>
                      <small>{s.role}</small>
                      {displaySongTitle(s.title)}
                    </span>
                    {Object.hasOwn(refs, s.key) && <FileMusic aria-label="PDF available" size={18} />}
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
              ))}
            </ol>
          </section>
          <section className="music-card music-side bg-surface" aria-label="Chord sheet">
            <div className="music-bar">
              <h2>{displaySongTitle(selected.title)}</h2>
              <label className={secondaryButton + ' cursor-pointer has-[:focus-visible]:outline-2'}>
                <Upload size={16} />
                {busy ? 'Uploading…' : path ? 'Replace PDF' : 'Upload PDF'}
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  className="sr-only"
                  disabled={busy || !!failure}
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    e.target.value = ''
                    if (!file) return
                    if (path) setReplacement({ key: selected.key, path, file })
                    else void upload(file, selected.key, null)
                  }}
                />
              </label>
            </div>
            {path ? (
              <PdfViewer key={path} path={path} title={displaySongTitle(selected.title)} />
            ) : (
              <div className="music-empty">
                <FileMusic />
                <h2>{failure ? 'Chord sheet unavailable' : 'No chord sheet yet'}</h2>
                <p>Upload a PDF up to 15 MB to reuse it whenever this song is scheduled.</p>
              </div>
            )}
          </section>
        </div>
      )}
      <ConfirmDialog
        open={!!replacement}
        title="Replace chord sheet?"
        message="This changes the PDF for every service using this song."
        confirmLabel="Replace PDF"
        onCancel={() => setReplacement(null)}
        onConfirm={() => {
          if (replacement) void upload(replacement.file, replacement.key, replacement.path)
        }}
      />
    </>
  )
}
