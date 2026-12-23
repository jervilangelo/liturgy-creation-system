import type { RealtimeChannel } from '@supabase/supabase-js'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FIELDS } from '../config/templates'
import { isNewSong } from '../utils/fieldValues'
import { supabase } from '../lib/supabase'
import type { FieldId, FieldValues, LiturgyDraft, TemplateId } from '../types/liturgy'
import { detectTemplate, todayIn, upcomingSunday } from '../utils/dateUtils'
import {
  acknowledged,
  fromServer,
  keepMine,
  localEdit,
  mergeServer,
  rejected,
  remoteField,
  TEMPLATE_KEY,
  acceptTheirs,
  type Conflict,
  type ServerDraft,
  type SharedState,
} from './draftState'
import { sessionId } from './identity'
import { detectArrivals, newTracker, type ArrivalTracker } from './arrivals'

export type Connection = 'connecting' | 'live' | 'reconnecting' | 'offline'
export type SaveStatus = 'saving' | 'saved' | 'offline' | 'failed'
export type Activity = 'editing' | 'selecting' | 'selecting a song'

export interface Editor {
  session: string
  name: string
  field: string | null
  activity: Activity | null
  at: number
  me: boolean
}

const TEXT_DEBOUNCE_MS = 700
const ACTIVITY_TTL_MS = 2 * 60 * 1000
const PRESENCE_MIN_GAP_MS = 6500
const DATE_KEY = 'liturgy:selected-date'
const recoveryKey = (date: string) => `liturgy:unsaved:${date}`

function initialDate(): string {
  try {
    const saved = localStorage.getItem(DATE_KEY)
    if (saved && /^\d{4}-\d{2}-\d{2}$/.test(saved) && saved >= todayIn()) return saved
  } catch {
    /* fall through */
  }
  return upcomingSunday()
}

function readRecovery(date: string): SharedState['pending'] {
  try {
    const raw = JSON.parse(localStorage.getItem(recoveryKey(date)) ?? '{}')
    return raw && typeof raw === 'object' ? raw : {}
  } catch {
    return {}
  }
}

type Rpc = { ok: boolean; reason?: string; rev?: number; version?: number; value?: string | null; editor?: string; by?: string; at?: string; state?: ServerDraft }

/**
 * The shared, live draft for one service date (Supabase). Every field change is saved
 * through a revision-checked database function, which broadcasts it to everyone on the
 * date's private channel; presence shows who is here and which field they are in.
 */
export function useSharedDraft(editorName: string | null) {
  const client = supabase!
  const [date, setDateState] = useState(initialDate)
  // The date chosen most recently (set synchronously): a slower answer for a date left behind is ignored.
  const selected = useRef<string | null>(null)
  const [state, setState] = useState<SharedState | null>(null)
  const [connection, setConnection] = useState<Connection>('connecting')
  const [online, setOnline] = useState(() => navigator.onLine)
  const [inflight, setInflight] = useState(0)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [editors, setEditors] = useState<Editor[]>([])
  const [focus, setFocusState] = useState<{ field: string; activity: Activity } | null>(null)
  /** Bumped to rebuild the channel after it closes (sleep, lost network, server restart). */
  const [channelEpoch, setChannelEpoch] = useState(0)
  /** Planners who joined this date's session since this tab joined (for join notifications). */
  const [arrivals, setArrivals] = useState<{ id: string; name: string; at: number }[]>([])
  const tracker = useRef<ArrivalTracker>(newTracker())
  const retryDelay = useRef(2000)

  const stateRef = useRef<SharedState | null>(null)
  const nameRef = useRef(editorName)
  const channelRef = useRef<RealtimeChannel | null>(null)
  const timers = useRef(new Map<string, number>())
  const sending = useRef(new Set<string>())
  const focusRef = useRef(focus)
  const sendRef = useRef<(field: string) => Promise<void>>(async () => {})
  const reloadRef = useRef<() => Promise<void>>(async () => {})
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    nameRef.current = editorName
    focusRef.current = focus
  }, [editorName, focus])
  // Re-evaluates "is editing" indicators so stale ones expire.
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(t)
  }, [])

  const commit = useCallback((next: SharedState | null) => {
    stateRef.current = next
    setState(next)
  }, [])
  const update = useCallback(
    (fn: (s: SharedState) => SharedState) => {
      const cur = stateRef.current
      if (cur) commit(fn(cur))
    },
    [commit],
  )

  // Unsaved edits are mirrored locally so a refresh or a dropped connection cannot lose them.
  useEffect(() => {
    if (!state) return
    try {
      if (Object.keys(state.pending).length) localStorage.setItem(recoveryKey(state.date), JSON.stringify(state.pending))
      else localStorage.removeItem(recoveryKey(state.date))
    } catch {
      /* optional */
    }
  }, [state])

  const editor = () => nameRef.current ?? 'Someone'

  /** Sends one pending field to the server; repeats while newer typing arrives. */
  const send = useCallback(
    async (field: string): Promise<void> => {
      const s = stateRef.current
      const p = s?.pending[field]
      if (!s || !p || s.conflicts[field] || s.status !== 'draft') return
      if (sending.current.has(field)) return
      sending.current.add(field)
      setInflight((n) => n + 1)
      const date = s.date
      const { data, error } = await client.rpc('set_liturgy_field', {
        p_date: date,
        p_field: field,
        p_value: p.value,
        p_base_rev: p.baseRev,
        p_editor: editor(),
      })
      sending.current.delete(field)
      setInflight((n) => n - 1)
      if (stateRef.current?.date !== date) return
      if (error) {
        setSaveError(navigator.onLine ? 'Changes could not be saved.' : null)
        return
      }
      const r = data as unknown as Rpc
      setSaveError(null)
      if (r.ok) update((st) => acknowledged(st, field, p.value, r.rev!))
      else if (r.reason === 'conflict') update((st) => rejected(st, field, r.value ?? '', r.rev!, r.editor))
      else if (r.reason === 'finalized') void reloadRef.current()
      const after = stateRef.current?.pending[field]
      if (after && after.value !== p.value && !stateRef.current?.conflicts[field]) void sendRef.current(field)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [client, update],
  )

  useEffect(() => {
    sendRef.current = send
  }, [send])

  const sendAll = useCallback(() => {
    for (const field of Object.keys(stateRef.current?.pending ?? {})) void send(field)
  }, [send])

  /** Re-reads the authoritative draft and merges it (first load, reconnect, finalization). */
  const reload = useCallback(async () => {
    const d = stateRef.current?.date ?? date
    const { data, error } = await client.rpc('open_liturgy_draft', { p_date: d, p_template: detectTemplate(d) })
    if ((selected.current ?? date) !== d) return
    if (error || !data) {
      setSaveError('Could not load the shared draft.')
      return
    }
    const row = data as unknown as ServerDraft
    const cur = stateRef.current
    if (cur && cur.date === row.service_date) commit(mergeServer(cur, row))
    else {
      const recovered = readRecovery(row.service_date)
      const base = fromServer(row)
      commit(Object.keys(recovered).length ? mergeServer({ ...base, version: -1, pending: recovered }, row) : base)
    }
    setSaveError(null)
    sendAll()
  }, [client, commit, date, sendAll])

  useEffect(() => {
    reloadRef.current = reload
  }, [reload])

  // Join the date's draft and channel; leave them when the date changes or the page closes.
  useEffect(() => {
    let active = true
    let retry: number | undefined
    const rejoinLater = () => {
      if (!active || retry) return
      setConnection('reconnecting')
      retry = window.setTimeout(() => {
        if (active) setChannelEpoch((e) => e + 1)
      }, retryDelay.current)
      retryDelay.current = Math.min(retryDelay.current * 2, 30_000)
    }
    try {
      localStorage.setItem(DATE_KEY, date)
    } catch {
      /* optional */
    }

    const channel = client.channel(`liturgy-draft:${date}`, { config: { private: true, presence: { key: sessionId } } })
    channelRef.current = channel
    const presencePayload = () => ({
      name: nameRef.current ?? 'Someone',
      session: sessionId,
      field: focusRef.current?.field ?? null,
      activity: focusRef.current?.activity ?? null,
      at: Date.now(),
    })

    channel
      .on('broadcast', { event: 'field' }, ({ payload }) => {
        update((s) => (s.date === date ? remoteField(s, payload.field, payload.value ?? '', payload.rev, payload.editor) : s))
      })
      .on('broadcast', { event: 'template' }, ({ payload }) => {
        update((s) =>
          s.date === date && payload.rev > (s.revs[TEMPLATE_KEY] ?? 0)
            ? {
                ...s,
                templateId: payload.template_id,
                templateOverridden: payload.template_overridden,
                revs: { ...s.revs, [TEMPLATE_KEY]: payload.rev },
                version: Math.max(s.version, payload.version),
              }
            : s,
        )
      })
      .on('broadcast', { event: 'reset' }, ({ payload }) => {
        update((s) => (s.date === date ? mergeServer(s, payload as ServerDraft) : s))
      })
      .on('broadcast', { event: 'status' }, ({ payload }) => {
        update((s) => (s.date === date ? mergeServer(s, payload as ServerDraft) : s))
      })
      .on('presence', { event: 'sync' }, () => {
        const list: Editor[] = []
        for (const [key, metas] of Object.entries(channel.presenceState<Omit<Editor, 'me'>>())) {
          const m = metas.at(-1)
          if (m) list.push({ ...m, session: key, me: key === sessionId })
        }
        if (!active) return
        setEditors(list.sort((a, b) => Number(b.me) - Number(a.me) || a.name.localeCompare(b.name)))
        const at = Date.now()
        const r = detectArrivals(tracker.current, list, nameRef.current, at)
        tracker.current = r.tracker
        if (r.arrivals.length) setArrivals((cur) => [...cur, ...r.arrivals.map((p) => ({ id: `${p.key}:${at}`, name: p.name, at }))].slice(-4))
      })

    void (async () => {
      await client.realtime.setAuth()
      if (!active) return
      channel.subscribe(async (status) => {
        if (!active) return
        if (status === 'SUBSCRIBED') {
          retryDelay.current = 2000
          // Every (re)join starts with a silent baseline: nobody already here is announced.
          tracker.current = { ...newTracker(), leftAt: tracker.current.leftAt }
          setConnection('live')
          lastTrack.current = Date.now()
          await channel.track(presencePayload())
          // Re-read the authoritative draft on every (re)join: anything broadcast between the
          // first load and the subscription, or while disconnected, is picked up here.
          void reloadRef.current()
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          // Rebuild the channel (with backoff) rather than stay disconnected.
          rejoinLater()
        }
      })
    })()
    void reloadRef.current()

    return () => {
      active = false
      window.clearTimeout(retry)
      channelRef.current = null
      void client.removeChannel(channel)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, channelEpoch])

  // Presence: sent only when the name or the focused field changes (never per keystroke), and
  // at most once every 6.5 s (Realtime allows 5 presence calls per client per 30 s); the last
  // state always goes out.
  const lastTrack = useRef(0)
  useEffect(() => {
    const channel = channelRef.current
    if (!channel || connection !== 'live') return
    const push = () => {
      lastTrack.current = Date.now()
      void channel.track({
        name: editorName ?? 'Someone',
        session: sessionId,
        field: focus?.field ?? null,
        activity: focus?.activity ?? null,
        at: Date.now(),
      })
    }
    const wait = lastTrack.current + PRESENCE_MIN_GAP_MS - Date.now()
    if (wait <= 0) {
      push()
      return
    }
    const t = window.setTimeout(push, wait)
    return () => window.clearTimeout(t)
  }, [editorName, focus, connection])

  // Back online, or back to this tab after it slept: rejoin if the channel is not live.
  const connectionRef = useRef(connection)
  useEffect(() => {
    connectionRef.current = connection
  }, [connection])
  useEffect(() => {
    const rejoin = () => {
      if (connectionRef.current !== 'live') {
        retryDelay.current = 2000
        setChannelEpoch((e) => e + 1)
      } else void reload()
    }
    const up = () => {
      setOnline(true)
      rejoin()
    }
    const down = () => setOnline(false)
    const visible = () => {
      if (document.visibilityState === 'visible') rejoin()
    }
    window.addEventListener('online', up)
    window.addEventListener('offline', down)
    document.addEventListener('visibilitychange', visible)
    return () => {
      window.removeEventListener('online', up)
      window.removeEventListener('offline', down)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [reload])

  // ---------- editing API (same shape as the local draft hook) ----------

  const setValue = useCallback(
    (id: FieldId, value: string) => {
      update((s) => localEdit(s, id, value))
      const old = timers.current.get(id)
      if (old) window.clearTimeout(old)
      // Typed text (passages, names, a new CPP song title) is sent after a pause, not per keystroke.
      const typed = FIELDS[id]?.kind === 'text' || (!!stateRef.current && isNewSong(id, stateRef.current.values as FieldValues))
      if (typed && value !== '') {
        timers.current.set(
          id,
          window.setTimeout(() => {
            timers.current.delete(id)
            void send(id)
          }, TEXT_DEBOUNCE_MS),
        )
      } else void send(id)
    },
    [send, update],
  )

  const clearValue = useCallback((id: FieldId) => setValue(id, ''), [setValue])

  const replaceValues = useCallback(
    async (values: FieldValues) => {
      const s = stateRef.current
      if (!s) return false
      for (const t of timers.current.values()) window.clearTimeout(t)
      timers.current.clear()
      const { data, error } = await client.rpc('replace_liturgy_values', {
        p_date: s.date,
        p_values: values as never,
        p_editor: editor(),
      })
      const r = data as unknown as Rpc
      if (error || !r?.ok || !r.state) {
        setSaveError(r?.reason === 'finalized' ? 'This liturgy is finalized.' : 'Could not update the shared draft.')
        return false
      }
      commit({ ...fromServer(r.state), conflicts: {} })
      return true
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [client, commit],
  )

  const setTemplateShared = useCallback(
    async (templateId: TemplateId) => {
      const s = stateRef.current
      if (!s) return
      const overridden = templateId !== detectTemplate(s.date)
      const prev = { templateId: s.templateId, templateOverridden: s.templateOverridden }
      commit({ ...s, templateId, templateOverridden: overridden })
      setInflight((n) => n + 1)
      const { data, error } = await client.rpc('set_liturgy_template', {
        p_date: s.date,
        p_template: templateId,
        p_overridden: overridden,
        p_base_rev: s.revs[TEMPLATE_KEY] ?? 0,
        p_editor: editor(),
      })
      setInflight((n) => n - 1)
      const r = data as unknown as Rpc
      if (!error && r?.ok) {
        update((st) => ({ ...st, revs: { ...st.revs, [TEMPLATE_KEY]: r.rev! }, version: Math.max(st.version, r.version!) }))
        setSaveError(null)
      } else {
        update((st) => ({ ...st, ...prev }))
        setSaveError(r?.reason === 'conflict' ? `${r.editor ?? 'Someone'} changed the template just now.` : 'Could not change the template.')
        void reload()
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [client, commit, update, reload],
  )

  const setDate = useCallback(
    (d: string) => {
      if (d === stateRef.current?.date) return
      // Send any typing still waiting on its pause; it is also kept locally until confirmed.
      for (const t of timers.current.values()) window.clearTimeout(t)
      timers.current.clear()
      sendAll()
      commit(null)
      setConnection('connecting')
      setEditors([])
      setArrivals([])
      tracker.current = newTracker()
      selected.current = d
      setDateState(d)
    },
    [commit, sendAll],
  )

  /** Sends everything pending and waits for the server (before finalizing). */
  const flush = useCallback(async (): Promise<boolean> => {
    for (const [field, t] of timers.current) {
      window.clearTimeout(t)
      timers.current.delete(field)
    }
    sendAll()
    for (let i = 0; i < 100; i++) {
      const s = stateRef.current
      if (!s) return false
      if (Object.keys(s.conflicts).length) return false
      if (!Object.keys(s.pending).length && sending.current.size === 0) return true
      await new Promise((r) => setTimeout(r, 100))
    }
    return false
  }, [sendAll])

  const resolveConflict = useCallback(
    (field: string, choice: 'mine' | 'theirs') => {
      update((s) => (choice === 'mine' ? keepMine(s, field) : acceptTheirs(s, field)))
      if (choice === 'mine') void send(field)
    },
    [send, update],
  )

  const finalize = useCallback(async (): Promise<Rpc> => {
    const s = stateRef.current
    if (!s) return { ok: false, reason: 'missing' }
    const { data, error } = await client.rpc('finalize_liturgy_draft', { p_date: s.date, p_version: s.version, p_editor: editor() })
    if (error) return { ok: false, reason: 'error' }
    const r = data as unknown as Rpc
    if (r.ok) update((st) => ({ ...st, status: 'finalized', finalizedBy: editor(), finalizedAt: new Date().toISOString(), version: r.version! }))
    else void reload()
    return r
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, update, reload])

  const reopen = useCallback(async () => {
    const s = stateRef.current
    if (!s) return false
    const { data, error } = await client.rpc('reopen_liturgy_draft', { p_date: s.date, p_editor: editor() })
    const ok = !error && (data as unknown as Rpc)?.ok
    await reload()
    return !!ok
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, reload])

  const setFocus = useCallback((field: string | null, activity: Activity = 'editing') => {
    setFocusState((cur) => (field ? (cur?.field === field && cur.activity === activity ? cur : { field, activity }) : null))
  }, [])

  // ---------- derived status ----------

  const pendingCount = state ? Object.keys(state.pending).length : 0
  const conflictCount = state ? Object.keys(state.conflicts).length : 0
  const saveStatus: SaveStatus = !online ? 'offline' : saveError ? 'failed' : inflight > 0 || pendingCount > 0 ? 'saving' : 'saved'

  const activityByField = useMemo(() => {
    const map: Record<string, { name: string; activity: Activity }[]> = {}
    for (const e of editors) {
      if (e.me || !e.field || !e.activity || now - e.at > ACTIVITY_TTL_MS) continue
      ;(map[e.field] ??= []).push({ name: e.name, activity: e.activity })
    }
    return map
  }, [editors, now])

  const draft: LiturgyDraft = {
    date,
    templateId: state?.templateId ?? detectTemplate(date),
    templateOverridden: state?.templateOverridden ?? false,
    values: state?.values ?? {},
  }

  return {
    draft,
    setDate,
    setTemplate: (id: TemplateId) => void setTemplateShared(id),
    setValue,
    clearValue,
    clearAll: () => void replaceValues({}),
    loadSaved: (saved: { date: string; templateId: TemplateId; values: FieldValues }) => {
      void replaceValues(saved.values).then((ok) => {
        if (ok && saved.templateId !== stateRef.current?.templateId) void setTemplateShared(saved.templateId)
      })
    },
    collab: {
      ready: !!state && state.date === date,
      connection: online ? connection : ('offline' as Connection),
      saveStatus,
      saveError,
      retry: () => {
        setSaveError(null)
        void reload()
      },
      editors,
      arrivals,
      dismissArrival: (id: string) => setArrivals((cur) => cur.filter((a) => a.id !== id)),
      activityByField,
      conflicts: (state?.conflicts ?? {}) as Record<string, Conflict>,
      conflictCount,
      resolveConflict,
      setFocus,
      status: state?.status ?? 'draft',
      finalizedBy: state?.finalizedBy ?? null,
      finalizedAt: state?.finalizedAt ?? null,
      flush,
      finalize,
      reopen,
    },
  }
}

export type Collab = ReturnType<typeof useSharedDraft>['collab']
