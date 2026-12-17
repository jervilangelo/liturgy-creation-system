import { useEffect, useEffectEvent, useState } from 'react'
import { Check, Copy, Download, Image, FileText, RotateCcw, Save } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { LISTS } from '../../config/assignments'
import { copyText } from '../../utils/clipboard'
import { formatServiceDate } from '../../utils/dateUtils'
import { heading, download, emptySchedule, scheduleText, lines, type Services } from '../../utils/worship'
import { ConfirmDialog } from '../ConfirmDialog'
import { primaryButton, secondaryButton } from '../ActionButtons'
import { schedulePng } from './poster'
import { Bar, Skeleton } from '../Skeleton'
import { SchedulePoster } from './SchedulePoster'

type Conflict = Record<string, { draft: string | null; saved: string | null }>
const db = supabase!
export function Monthly({
  month,
  dirty,
  setDirty,
  notify,
  onReady,
}: {
  month: string
  dirty: boolean
  setDirty: (v: boolean) => void
  notify: (msg: string, error?: boolean) => void
  /** Called once the first schedule (or its error) is on screen. */
  onReady?: () => void
}) {
  const [rows, setRows] = useState<Services>(() => emptySchedule(month))
  const [version, setVersion] = useState<number | null>(null)
  const [poster, setPoster] = useState(false)
  const [loadingError, setError] = useState(false)
  const [stale, setStale] = useState(false)
  const [busy, setBusy] = useState(false)
  const [dialog, setDialog] = useState<'clear' | 'reload' | Conflict | null>(null)
  const [attempt, reload] = useState(0)
  const shown = version !== null || loadingError
  useEffect(() => {
    if (shown) onReady?.()
  }, [shown, onReady])
  const first = month + '-01'
  const text = scheduleText(rows)
  const onVersion = useEffectEvent((incoming: number) => {
    if (version === null || incoming <= version || busy) return
    if (dirty) setStale(true)
    else refresh()
  })
  useEffect(() => {
    let active = true
    const check = async () => {
      const { data } = await db.from('music_schedules').select('version').eq('month_start', first).maybeSingle()
      if (active && data) onVersion(data.version)
    }
    window.addEventListener('focus', check)
    const channel = db
      .channel('music-' + month)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'music_schedules', filter: 'month_start=eq.' + first },
        ({ new: next }) => {
          if (active && 'version' in next) onVersion(Number(next.version))
        },
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') void check()
      })
    return () => {
      active = false
      window.removeEventListener('focus', check)
      void db.removeChannel(channel)
    }
  }, [month, first])
  useEffect(() => {
    let active = true

    db.from('music_schedules')
      .select('services,version')
      .eq('month_start', first)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return
        if (error) {
          setError(true)
          return
        }
        setRows(data ? (data.services as Services) : emptySchedule(month))
        setVersion(data?.version ?? 0)
        setDirty(false)
        setStale(false)
      })
    return () => {
      active = false
    }
  }, [attempt, first, month, setDirty])
  function refresh() {
    setError(false)
    setVersion(null)
    reload((n) => n + 1)
  }
  const save = async (confirm: Conflict = {}) => {
    if (busy || version === null) return
    setBusy(true)
    try {
      const { data, error } = await db.rpc('save_music_schedule', {
        p_month: first,
        p_services: rows,
        p_version: version,
        p_confirm: confirm,
      })
      if (error?.message === 'Leader conflict') {
        setDialog(JSON.parse(error.details) as Conflict)
        return
      }
      if (error?.code === '40001') {
        setStale(true)
        return
      }
      if (error || data === null) throw Error()
      setVersion(data)
      setDirty(false)
      notify('Music team schedule saved.')
    } catch {
      notify('Could not save the schedule. Check the connection and retry.', true)
    } finally {
      setBusy(false)
    }
  }
  function confirmAction() {
    setDialog(null)
    if (dialog === 'clear') {
      setRows(emptySchedule(month))
      setDirty(true)
    } else if (dialog === 'reload') refresh()
    else if (dialog) void save(dialog)
  }
  if (loadingError)
    return (
      <div role="alert">
        Could not retrieve the schedule.{' '}
        <button className={secondaryButton} onClick={refresh}>
          Retry
        </button>
      </div>
    )
  if (version === null)
    return (
      <Skeleton label="Loading schedule…" className="worship-grid" style={{ gap: 'var(--gutter)' }}>
        <section className="music-card bg-surface">
          <div className="music-bar">
            <Bar kind="title" w="42%" />
          </div>
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="music-row">
              <Bar kind="title" w="36%" />
              <Bar kind="block" h={40} />
              <Bar kind="block" h={40} />
              <Bar kind="block" h={40} />
            </div>
          ))}
        </section>
        <section className="music-card music-side bg-surface">
          <div className="music-document skeleton-text">
            <Bar w="48%" />
            {Array.from({ length: 4 }, (_, i) => (
              <span key={i} className="skeleton-group">
                <Bar w="40%" />
                <Bar w="56%" />
                <Bar w="50%" />
              </span>
            ))}
          </div>
        </section>
      </Skeleton>
    )
  return (
    <div className="worship-grid">
      <section className="music-card bg-surface">
        <div className="music-bar">
          <h2>{heading}</h2>
          <span className="text-xs text-muted" role="status">
            {dirty ? (
              'Unsaved changes'
            ) : version > 0 ? (
              <span className="flex gap-1 text-success">
                <Check size={15} />
                Saved
              </span>
            ) : null}
          </span>
        </div>
        {stale && (
          <div className="p-3 bg-notice-bg text-notice-ink" role="alert">
            This month changed elsewhere.{' '}
            <button className="underline" onClick={() => setDialog('reload')}>
              Reload schedule
            </button>
          </div>
        )}
        {Object.keys(rows)
          .sort()
          .map((day) => (
            <fieldset className="music-row" key={day} disabled={busy}>
              <legend>{formatServiceDate(day)}</legend>
              {lines.map(([key, label]) => {
                const change = (value: string) => {
                  setDirty(true)
                  setRows({ ...rows, [day]: { ...rows[day], [key]: value } })
                }
                return (
                  <label key={key}>
                    {label}
                    {key === 'leader' ? (
                      <select value={rows[day].leader} onChange={(e) => change(e.target.value)}>
                        <option value="">Unassigned</option>
                        {LISTS.musicLead.map((name) => (
                          <option key={name}>{name}</option>
                        ))}
                      </select>
                    ) : (
                      <input
                        value={rows[day][key]}
                        maxLength={200}
                        placeholder="Names, separated by commas"
                        onChange={(e) => change(e.target.value)}
                      />
                    )}
                  </label>
                )
              })}
            </fieldset>
          ))}
        <div className="music-bar">
          <button className={primaryButton} disabled={busy || stale} onClick={() => void save()}>
            <Save size={16} />
            {busy ? 'Saving…' : 'Save Schedule'}
          </button>
          <button className={secondaryButton} disabled={busy} onClick={() => setDialog('clear')}>
            <RotateCcw size={16} />
            Clear Schedule
          </button>
        </div>
      </section>
      <section className="music-card music-side bg-surface">
        <div className="music-bar">
          <div className="music-switch">
            <button aria-pressed={!poster} onClick={() => setPoster(false)}>
              <FileText size={16} />
              Text Preview
            </button>
            <button aria-pressed={poster} onClick={() => setPoster(true)}>
              <Image size={16} />
              Poster Preview
            </button>
          </div>
        </div>
        <div className="music-document">
          <div hidden={poster} className="whitespace-pre-wrap break-words">
            {text}
          </div>
          {poster && <SchedulePoster rows={rows} />}
        </div>
        <div className="music-bar">
          <button
            className={primaryButton}
            onClick={() =>
              void copyText(text)
                .then(() => notify('Schedule copied.'))
                .catch(() => notify('Could not copy the schedule.', true))
            }
          >
            <Copy size={16} />
            Copy Schedule
          </button>
          <button
            className={secondaryButton}
            onClick={() => {
              void schedulePng(rows)
                .then((blob) => download(blob, 'ECCM Music Team Schedule ' + month + '.png'))
                .catch(() => notify('Could not export the poster.', true))
            }}
          >
            <Download size={16} />
            Download Poster
          </button>
        </div>
      </section>
      <ConfirmDialog
        open={dialog !== null}
        title={
          dialog === 'clear'
            ? 'Clear this schedule?'
            : dialog === 'reload'
              ? 'Discard local edits?'
              : 'Replace existing music leads?'
        }
        message={
          dialog === 'clear'
            ? 'Clear this month’s assignments in the editor. Save to confirm the changes. Blank leaders leave liturgies unchanged.'
            : dialog === 'reload'
              ? 'Load the latest saved schedule for this month.'
              : 'Saving will update the following liturgies and their drafts.'
        }
        confirmLabel={dialog === 'clear' ? 'Clear Schedule' : dialog === 'reload' ? 'Reload' : 'Replace and Save'}
        onCancel={() => setDialog(null)}
        onConfirm={confirmAction}
      >
        {dialog &&
          typeof dialog === 'object' &&
          Object.entries(dialog).map(([day, c]) => (
            <p key={day} className="mt-3 text-sm">
              <strong>{formatServiceDate(day)}</strong>
              <br />
              {[...new Set([c.saved, c.draft].filter(Boolean))].join(' / ')} → {rows[day].leader}
            </p>
          ))}
      </ConfirmDialog>
    </div>
  )
}
