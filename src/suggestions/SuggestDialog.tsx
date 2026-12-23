import { CircleAlert, Info, Loader2 } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { displaySongTitle } from '../../shared/songs'
import { findDuplicates, type StoredStatus, type Suggestion } from '../../shared/songSuggestions'
import { youtubeId, type VideoResult } from '../../shared/youtube'
import { primaryButton, secondaryButton } from '../components/ActionButtons'
import { createSuggestion, SuggestionApiError, updateSuggestion } from '../services/songSuggestions'
import { videoInfo } from '../services/youtube'
import { formatServiceDate } from '../utils/dateUtils'
import { ThemePicker } from './ThemePicker'

const STATUS_CHOICES: StoredStatus[] = ['Pending', 'Deferred', 'Withdrawn']

/** Suggest a song, or edit one. Suggested By is the planner profile chosen on this device. */
export function SuggestDialog({ editing, suggestions, songTitles, themes, suggestedBy, onClose, onSaved }: {
  editing: Suggestion | null
  suggestions: readonly Suggestion[]
  songTitles: readonly string[]
  themes: readonly string[]
  suggestedBy: string | null
  onClose: () => void
  onSaved: (s: Suggestion, created: boolean) => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [title, setTitle] = useState(editing?.title ?? '')
  const initialLink = editing?.links.find((l) => youtubeId(l)) ?? editing?.links[0] ?? ''
  const [link, setLink] = useState(initialLink)
  const [author, setAuthor] = useState(editing?.author ?? '')
  const [picked, setPicked] = useState<string[]>(editing?.themes ?? [])
  const [remarks, setRemarks] = useState(editing?.remarks ?? '')
  const [status, setStatus] = useState<StoredStatus>(editing?.status && STATUS_CHOICES.includes(editing.status) ? editing.status : 'Pending')
  const [reintro, setReintro] = useState(false)
  const [distinct, setDistinct] = useState(false)
  const [touched, setTouched] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [video, setVideo] = useState<{ id: string; info: VideoResult | null; failed: boolean } | null>(null)

  useEffect(() => {
    ref.current?.showModal()
  }, [])
  const id = youtubeId(link)
  useEffect(() => {
    if (!id) return
    let live = true
    const t = window.setTimeout(() => {
      videoInfo(id).then(
        (info) => live && setVideo({ id, info, failed: false }),
        () => live && setVideo({ id, info: null, failed: true }),
      )
    }, 350)
    return () => {
      live = false
      window.clearTimeout(t)
    }
  }, [id])
  const shownVideo = video && video.id === id ? video : null

  const dup = title.trim() ? findDuplicates(title, author, songTitles, suggestions, editing) : { songList: null, suggestions: [] }
  const activeDup = dup.suggestions.find((s) => !s.schedule && s.status !== 'Finalized' && s.status !== 'Introduced') ?? null
  const titleChanged = !editing || title.trim() !== editing.title
  const listedBlock = !editing && !!dup.songList && !reintro
  const dupBlock = titleChanged && !!activeDup && !distinct
  // Older rows may have no link or a non-YouTube one; editing them doesn't force a change.
  const linkUnchanged = !!editing && link.trim() === initialLink
  const linkError = linkUnchanged ? null : !link.trim() ? 'Enter a YouTube link.' : !id ? 'That isn’t a YouTube video link. Use a youtube.com/watch, youtu.be, embed or shorts link.' : null
  const titleError = !title.trim() ? 'Enter the song title.' : null

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setTouched(true)
    if (titleError || linkError || listedBlock || dupBlock) return
    setSaving(true)
    setError(null)
    try {
      if (editing) {
        const patch = {
          ...(title.trim() !== editing.title ? { title: title.trim() } : {}),
          ...(!linkUnchanged ? { link: link.trim() } : {}),
          ...(author.trim() !== editing.author ? { author: author.trim() } : {}),
          ...(picked.join('|') !== editing.themes.join('|') ? { themes: picked } : {}),
          ...(remarks.trim() !== editing.remarks ? { remarks: remarks.trim() } : {}),
          ...(status !== (editing.status ?? 'Pending') ? { status } : {}),
        }
        onSaved(Object.keys(patch).length ? await updateSuggestion(editing, patch) : editing, false)
      } else {
        onSaved(await createSuggestion({ title: title.trim(), link: link.trim(), author: author.trim(), themes: picked, remarks: remarks.trim(), suggestedBy: suggestedBy ?? '' }, distinct), true)
      }
    } catch (err) {
      setError(err instanceof SuggestionApiError && err.status === 409 && !editing ? 'This song was suggested by someone else just now. Refresh the list to see it.' : (err as Error).message)
      setSaving(false)
    }
  }

  return (
    <dialog ref={ref} className="ss-dialog" aria-labelledby="ss-dialog-title" onCancel={(e) => { e.preventDefault(); if (!saving) onClose() }}>
      <form onSubmit={submit} noValidate>
        <header className="ss-dialog-head">
          <h2 id="ss-dialog-title">{editing ? 'Edit Suggestion' : 'Suggest a Song'}</h2>
          <p>{editing ? `Row ${editing.row} in Proposed New Songs` : 'For an upcoming Congregational Prayer and Praise.'}</p>
        </header>
        <div className="ss-dialog-body">
          <label className="ss-field">
            <span>Song Title <em>Required</em></span>
            <input value={title} onChange={(e) => { setTitle(e.target.value); setReintro(false); setDistinct(false) }} autoFocus={!editing} maxLength={200} aria-invalid={touched && !!titleError} autoComplete="off" spellCheck={false} />
            {touched && titleError && <small className="ss-error">{titleError}</small>}
          </label>
          {!editing && dup.songList && (
            <div className="ss-note" role="status">
              <Info size={15} aria-hidden="true" />
              <div>
                <p>This song is already in the SongList ({displaySongTitle(dup.songList)}). Would you like to suggest it for reintroduction instead?</p>
                {reintro ? <p className="ss-ok">It will be suggested for reintroduction; no new SongList row is added.</p> : (
                  <button type="button" className={secondaryButton + ' ss-small'} onClick={() => setReintro(true)}>Suggest for Reintroduction</button>
                )}
              </div>
            </div>
          )}
          {titleChanged && activeDup && (
            <div className="ss-note is-warn" role="status">
              <CircleAlert size={15} aria-hidden="true" />
              <div>
                <p>“{activeDup.title}” is already suggested{activeDup.suggestedBy ? ` by ${activeDup.suggestedBy}` : ''}{activeDup.suggestedAt ? ` on ${formatServiceDate(activeDup.suggestedAt)}` : ''}.</p>
                <label className="ss-check"><input type="checkbox" checked={distinct} onChange={(e) => setDistinct(e.target.checked)} /> This is a different song with the same title</label>
              </div>
            </div>
          )}
          <label className="ss-field">
            <span>YouTube Link <em>Required</em></span>
            <input type="url" inputMode="url" value={link} onChange={(e) => setLink(e.target.value)} onBlur={() => link && setTouched(true)} placeholder="https://www.youtube.com/watch?v=…" aria-invalid={touched && !!linkError} autoComplete="off" spellCheck={false} />
            {touched && linkError && <small className="ss-error">{linkError}</small>}
          </label>
          {id && (
            <div className="ss-video" aria-live="polite">
              <img src={`https://i.ytimg.com/vi/${id}/mqdefault.jpg`} alt="" width={96} height={54} loading="lazy" />
              <div>
                {shownVideo?.info ? <><p className="ss-video-title">{shownVideo.info.title}</p><p className="ss-muted">{shownVideo.info.channel}</p></>
                  : shownVideo?.failed ? <p className="ss-muted">Video details aren’t available. The link can still be saved.</p>
                  : <p className="ss-muted"><Loader2 size={13} className="ss-spin" aria-hidden="true" /> Checking the video…</p>}
              </div>
            </div>
          )}
          <label className="ss-field">
            <span>Words &amp; Music By</span>
            <input value={author} onChange={(e) => setAuthor(e.target.value)} maxLength={200} autoComplete="off" />
          </label>
          <div className="ss-field">
            <span id="ss-theme-label">Theme</span>
            <ThemePicker value={picked} options={themes} onChange={setPicked} />
          </div>
          <label className="ss-field">
            <span>Remarks</span>
            <textarea value={remarks} onChange={(e) => setRemarks(e.target.value)} maxLength={1000} rows={2} />
          </label>
          {editing && (
            <label className="ss-field">
              <span>Status</span>
              <select value={status} onChange={(e) => setStatus(e.target.value as StoredStatus)}>
                {(editing.status && !STATUS_CHOICES.includes(editing.status) ? [editing.status, ...STATUS_CHOICES] : STATUS_CHOICES).map((s) => <option key={s}>{s}</option>)}
              </select>
            </label>
          )}
          <p className="ss-muted ss-by">
            {editing ? <>Suggested by {editing.suggestedBy || 'someone (not recorded)'}{editing.suggestedAt ? ` · ${formatServiceDate(editing.suggestedAt)}` : ''}</>
              : suggestedBy ? <>Suggested by {suggestedBy} · today (Philippine Time)</> : <>No planner profile is chosen on this device, so Suggested By will be left blank.</>}
          </p>
          {error && <p className="ss-error" role="alert">{error}</p>}
        </div>
        <footer className="ss-dialog-foot">
          <button type="button" className={secondaryButton} onClick={onClose} disabled={saving}>Cancel</button>
          <button type="submit" className={primaryButton} disabled={saving || (touched && !!(titleError || linkError)) || listedBlock || dupBlock}>
            {saving ? <><Loader2 size={15} className="ss-spin" aria-hidden="true" /> Saving…</> : editing ? 'Save Changes' : 'Suggest Song'}
          </button>
        </footer>
      </form>
    </dialog>
  )
}
