import { ChevronLeft, ChevronRight, Info } from 'lucide-react'
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { HOLIDAY_TYPE_LABEL, holidaysOn, isVerifiedYear, pendingFor, upcomingHolidays, type PhilippineHoliday } from '../data/holidays/philippines'
import { addDays, addMonths, clockText, longDate, manilaDate, monthGrid, monthTitle, msToNextMinute, shortDate } from '../utils/manilaTime'

const SHORT_TYPE: Record<PhilippineHoliday['type'], string> = { regular: 'Regular', 'special-non-working': 'Non-working', 'special-working': 'Working' }
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/** The current Philippine time, re-rendered only here, once a minute and on returning to the tab. */
function useManilaNow() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    let timer = 0
    const tick = () => {
      setNow(new Date())
      timer = window.setTimeout(tick, msToNextMinute() + 50)
    }
    timer = window.setTimeout(tick, msToNextMinute() + 50)
    const wake = () => {
      if (document.visibilityState !== 'visible') return
      window.clearTimeout(timer)
      tick()
    }
    document.addEventListener('visibilitychange', wake)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', wake)
    }
  }, [])
  return now
}

/**
 * Philippine Time in the header, beside the appearance button. It opens a small calendar with the
 * national holidays from the verified proclamation data. Informational only: choosing a date here
 * changes nothing else in the workspace.
 */
export function PhClock() {
  const now = useManilaNow()
  const today = manilaDate(now)
  const time = clockText(now)
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent | globalThis.KeyboardEvent) => {
      if (e instanceof globalThis.KeyboardEvent) {
        if (e.key !== 'Escape') return
        setOpen(false)
        button.current?.focus()
      } else if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', close)
    }
  }, [open])

  return (
    <div ref={ref} className="ph-clock relative">
      <button
        ref={button}
        type="button"
        className="ph-clock-button"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`Philippine Time ${time}, ${longDate(today)}. Open calendar.`}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="ph-clock-zone">PHT</span>
        <time className="ph-clock-time" dateTime={now.toISOString()}>{time}</time>
      </button>
      {open && <MiniCalendar today={today} time={time} onClose={() => { setOpen(false); button.current?.focus() }} />}
    </div>
  )
}

function MiniCalendar({ today, time, onClose }: { today: string; time: string; onClose: () => void }) {
  const titleId = useId()
  const [view, setView] = useState(() => ({ year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) }))
  const [selected, setSelected] = useState(today)
  const [focusDate, setFocusDate] = useState(today)
  const grid = useRef<HTMLDivElement>(null)
  const cells = monthGrid(view.year, view.month)
  const verified = isVerifiedYear(view.year)
  const chosen = holidaysOn(selected)
  const upcoming = upcomingHolidays(today, 3)
  const pending = pendingFor(view.year)

  const go = useCallback((date: string) => {
    setFocusDate(date)
    setView({ year: Number(date.slice(0, 4)), month: Number(date.slice(5, 7)) })
  }, [])
  useEffect(() => {
    grid.current?.querySelector<HTMLButtonElement>(`[data-date="${focusDate}"]`)?.focus({ preventScroll: true })
  }, [focusDate, view])

  const onKey = (e: KeyboardEvent) => {
    const step: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }
    if (e.key in step) {
      e.preventDefault()
      go(addDays(focusDate, step[e.key]))
    } else if (e.key === 'PageUp' || e.key === 'PageDown') {
      e.preventDefault()
      const ym = addMonths({ year: Number(focusDate.slice(0, 4)), month: Number(focusDate.slice(5, 7)) }, e.key === 'PageUp' ? -1 : 1)
      go(`${ym.year}-${String(ym.month).padStart(2, '0')}-${String(Math.min(Number(focusDate.slice(8)), 28)).padStart(2, '0')}`)
    } else if (e.key === 'Home') {
      e.preventDefault()
      go(today)
    }
  }
  const month = (n: number) => {
    const next = addMonths(view, n)
    setView(next)
    setFocusDate(`${next.year}-${String(next.month).padStart(2, '0')}-01`)
  }

  return (
    <div className="mini-calendar" role="dialog" aria-labelledby={titleId}>
      <header className="mini-cal-now">
        <p className="mini-cal-time">{time} <span>PHT</span></p>
        <p className="mini-cal-date">{longDate(today)}</p>
      </header>

      <div className="mini-cal-nav">
        <h2 id={titleId} aria-live="polite">{monthTitle(view.year, view.month)}</h2>
        <div>
          <button type="button" className="mini-cal-icon" aria-label="Previous month" onClick={() => month(-1)}><ChevronLeft size={16} aria-hidden="true" /></button>
          <button type="button" className="mini-cal-today" onClick={() => { go(today); setSelected(today) }}>Today</button>
          <button type="button" className="mini-cal-icon" aria-label="Next month" onClick={() => month(1)}><ChevronRight size={16} aria-hidden="true" /></button>
        </div>
      </div>

      <div ref={grid} className="mini-cal-grid" role="grid" aria-labelledby={titleId} onKeyDown={onKey}>
        <div role="row" className="mini-cal-row">
          {WEEKDAYS.map((d, i) => <span key={d} role="columnheader" aria-label={WEEKDAY_NAMES[i]} className={i === 0 ? 'is-sunday' : undefined}>{d.slice(0, 1)}</span>)}
        </div>
        {Array.from({ length: 6 }, (_, w) => (
          <div role="row" className="mini-cal-row" key={w}>
            {cells.slice(w * 7, w * 7 + 7).map((c) => {
              const hs = holidaysOn(c.date)
              const national = hs.filter((h) => h.scope === 'national')
              const kind = (national[0] ?? hs[0])?.type
              const label = [longDate(c.date), c.date === today ? 'today' : null, ...hs.map((h) => `${h.name}, ${HOLIDAY_TYPE_LABEL[h.type]}${h.area ? ` (${h.area} only)` : ''}`)].filter(Boolean).join('. ')
              return (
                <span role="gridcell" key={c.date} aria-selected={c.date === selected}>
                  <button
                    type="button"
                    data-date={c.date}
                    tabIndex={c.date === focusDate ? 0 : -1}
                    className={'mini-cal-day' + (c.inMonth ? '' : ' is-outside') + (c.date === today ? ' is-today' : '') + (c.date === selected ? ' is-selected' : '') + (c.weekday === 0 ? ' is-sunday' : '')}
                    aria-label={label}
                    aria-current={c.date === today ? 'date' : undefined}
                    title={hs.map((h) => `${h.name} · ${HOLIDAY_TYPE_LABEL[h.type]}`).join('\n') || undefined}
                    onClick={() => { setSelected(c.date); setFocusDate(c.date) }}
                  >
                    {c.day}
                    {kind && <i className={`mini-cal-dot is-${kind}${national.length ? '' : ' is-local'}`} aria-hidden="true" />}
                  </button>
                </span>
              )
            })}
          </div>
        ))}
      </div>

      <section className="mini-cal-detail" aria-live="polite">
        <p className="mini-cal-detail-date">{longDate(selected)}{selected === today ? ' · Today' : ''}</p>
        {chosen.length ? chosen.map((h) => <HolidayLine key={h.id} h={h} />) : (
          <p className="mini-cal-muted">{isVerifiedYear(Number(selected.slice(0, 4))) ? 'No national holiday on this date.' : 'Holidays for this year haven’t been verified yet.'}</p>
        )}
      </section>

      {!verified && <p className="mini-cal-note"><Info size={13} aria-hidden="true" /> Confirmed holidays for {view.year} aren’t available yet. They’re added once the government proclaims them.</p>}
      {verified && pending.length > 0 && <p className="mini-cal-note"><Info size={13} aria-hidden="true" /> {pending.join(' and ')} {view.year} will be added when proclaimed.</p>}

      <section className="mini-cal-upcoming">
        <h3>Upcoming holidays</h3>
        {upcoming.length ? (
          <ul>
            {upcoming.map((h) => (
              <li key={h.id}>
                <button type="button" onClick={() => { go(h.date); setSelected(h.date) }}>
                  <i className={`mini-cal-dot is-${h.type}`} aria-hidden="true" />
                  <span className="mini-cal-up-date">{shortDate(h.date)}</span>
                  <span className="mini-cal-up-name">{h.name}</span>
                  <span className="mini-cal-up-type">{SHORT_TYPE[h.type]}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : <p className="mini-cal-muted">No verified upcoming holidays yet.</p>}
      </section>

      <footer className="mini-cal-legend" aria-label="Legend">
        <span><i className="mini-cal-dot is-regular" aria-hidden="true" />Regular</span>
        <span><i className="mini-cal-dot is-special-non-working" aria-hidden="true" />Special non-working</span>
        <span><i className="mini-cal-dot is-special-working" aria-hidden="true" />Special working</span>
      </footer>
      <button type="button" className="sr-only" onClick={onClose}>Close calendar</button>
    </div>
  )
}

function HolidayLine({ h }: { h: PhilippineHoliday }) {
  return (
    <div className="mini-cal-holiday">
      <i className={`mini-cal-dot is-${h.type}`} aria-hidden="true" />
      <div>
        <p className="mini-cal-holiday-name">{h.name}</p>
        <p className="mini-cal-muted">
          {HOLIDAY_TYPE_LABEL[h.type]} · {h.scope === 'national' ? 'Nationwide' : `${h.area} only`}
          {' · '}<a href={h.sourceUrl} target="_blank" rel="noreferrer">{h.proclamationReference}</a>
        </p>
      </div>
    </div>
  )
}
