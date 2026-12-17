import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, CalendarDays, Music2 } from 'lucide-react'
import { Header } from '../components/Header'
import { ModuleLoading } from '../components/ModuleLoading'
import { MODULE_COPY, useModuleEntry } from '../components/moduleEntry'
import { Toast } from '../components/Toast'
import { Weekly } from '../components/worship/Weekly'
import { Monthly } from '../components/worship/Monthly'
import { setNavigationGuard } from '../lib/router'
import { addDays, upcomingSunday, isSunday, todayIn } from '../utils/dateUtils'
import { monthStep } from '../utils/worship'
import './worship.css'

const leave = 'Discard unsaved music team schedule changes?'
export default function WorshipPage({ onSignOut }: { onSignOut: () => void }) {
  const [weekly, setWeekly] = useState(true)
  const [date, setDate] = useState(() => upcomingSunday())
  const [month, setMonth] = useState(() => todayIn().slice(0, 7))
  const [dirty, setDirty] = useState(false)
  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'error' }>()
  const timer = useRef<number>(undefined)
  const [shown, setShown] = useState(false)
  const markShown = useCallback(() => setShown(true), [])
  const entry = useModuleEntry(shown ? 'ready' : 'loading')
  useEffect(() => () => window.clearTimeout(timer.current), [])
  function notify(message: string, error = false) {
    window.clearTimeout(timer.current)
    setToast({ message, tone: error ? 'error' : 'success' })
    timer.current = window.setTimeout(() => setToast(undefined), 4000)
  }
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = true
    }
    setNavigationGuard(() => window.confirm(leave))
    window.addEventListener('beforeunload', warn)
    return () => {
      setNavigationGuard(null)
      window.removeEventListener('beforeunload', warn)
    }
  }, [dirty])
  function choose(value: string) {
    if (!value || Number(value.slice(0, 4)) < 1900 || !/^[1-9]\d{3}-/.test(value)) return
    if (weekly) {
      if (!isSunday(value)) {
        notify('Choose a Sunday.', true)
        return
      }
      setDate(value)
    } else if (/^\d{4}-(0[1-9]|1[0-2])$/.test(value) && (!dirty || window.confirm(leave))) {
      setDirty(false)
      setMonth(value)
    }
  }
  function step(n: number) {
    choose(weekly ? addDays(date, 7 * n) : monthStep(month, n))
  }
  return (
    <div className="workspace worship min-h-dvh" data-module={entry.attr}>
      <Header
        module="worship"
        onSignOut={() => {
          if (!dirty || window.confirm(leave)) onSignOut()
        }}
      />
      <ModuleLoading state={entry.state} {...MODULE_COPY.worship} />
      <main className="mx-auto">
        <div className="music-tools">
          <div className="music-switch" role="group" aria-label="Worship view">
            <button aria-pressed={weekly} onClick={() => setWeekly(true)}>
              <Music2 />
              Weekly Worship
            </button>
            <button aria-pressed={!weekly} onClick={() => setWeekly(false)}>
              <CalendarDays />
              Music Team Schedule
            </button>
          </div>
          <div className="music-date">
            <button aria-label={weekly ? 'Previous Sunday' : 'Previous month'} onClick={() => step(-1)}>
              <ChevronLeft />
            </button>
            <input
              key={String(weekly)}
              type={weekly ? 'date' : 'month'}
              min={weekly ? '1900-01-07' : '1900-01'}
              max={weekly ? '9999-12-31' : '9999-12'}
              step={weekly ? 7 : 1}
              value={weekly ? date : month}
              aria-label={weekly ? 'Service date' : 'Schedule month'}
              onChange={(e) => choose(e.target.value)}
            />
            <button aria-label={weekly ? 'Next Sunday' : 'Next month'} onClick={() => step(1)}>
              <ChevronRight />
            </button>
          </div>
        </div>
        {weekly && <Weekly key={date} date={date} notify={notify} onReady={markShown} />}
        {(!weekly || dirty) && (
          <div hidden={weekly}>
            <Monthly key={month} month={month} dirty={dirty} setDirty={setDirty} notify={notify} onReady={markShown} />
          </div>
        )}
      </main>
      <Toast message={toast?.message ?? null} tone={toast?.tone} />
    </div>
  )
}
