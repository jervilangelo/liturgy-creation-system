import { useEffect, useRef } from 'react'
import { normalizeTitle, type Song } from '../../shared/songs'
import { CPP_SLOTS, titleKey, type CppSlot, type RegisterSong, type RegistrationResult, type StoredStatus, type Suggestion, type SuggestionInput } from '../../shared/songSuggestions'
import { readEditorName } from '../collab/identity'
import { supabase } from '../lib/supabase'
import type { TemplateId } from '../types/liturgy'
import { detectTemplate } from '../utils/dateUtils'
import { getAccessToken } from './auth'
import { saveRecording, songKey, videoInfo } from './youtube'

/**
 * Song Suggestion's data. Suggestions come from the Proposed New Songs tab through
 * /api/song-suggestions (credentials stay on the server). CPP selections are read from the
 * Liturgy Planning drafts and finalized liturgies themselves, never copied: those stay the
 * authoritative record of what each service sings.
 */
const ENDPOINT = `${import.meta.env.BASE_URL}api/song-suggestions`
export class SuggestionApiError extends Error {
  status: number
  body: Record<string, unknown>
  constructor(message: string, status: number, body: Record<string, unknown>) {
    super(message)
    this.status = status
    this.body = body
  }
}

async function call<T>(init?: { body: object }): Promise<T> {
  const token = await getAccessToken()
  let res: Response
  try {
    res = await fetch(ENDPOINT, {
      method: init ? 'POST' : 'GET',
      headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(init ? { 'content-type': 'application/json' } : {}) },
      body: init ? JSON.stringify(init.body) : undefined,
    })
  } catch {
    throw new SuggestionApiError('Could not reach the server. Check the connection and try again.', 0, {})
  }
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>
  if (!res.ok && !(init && 'results' in body)) throw new SuggestionApiError(typeof body.error === 'string' ? body.error : `Request failed (${res.status}).`, res.status, body)
  return body as T
}

export const fetchSuggestions = () => call<{ suggestions: Suggestion[]; extended: boolean; fetchedAt: string }>()
export const createSuggestion = (suggestion: SuggestionInput, distinct = false) => call<{ suggestion: Suggestion }>({ body: { action: 'create', suggestion, distinct } }).then((r) => r.suggestion)
export const updateSuggestion = (s: Suggestion, patch: Partial<SuggestionInput> & { status?: StoredStatus }) =>
  call<{ suggestion: Suggestion }>({ body: { action: 'update', ref: { id: s.id, row: s.row, title: s.title }, patch } }).then((r) => r.suggestion)
export const registerCpp = (serviceDate: string, songs: RegisterSong[], ids: Partial<Record<CppSlot, string>> = {}) =>
  call<{ results: RegistrationResult[] }>({ body: { action: 'register', serviceDate, songs, ids } }).then((r) => r.results)

// ---------------------------------------------------------------- CPP selections (Liturgy Planning)
export interface CppService {
  date: string
  /** The draft's template, or the date's usual one when no draft exists yet. */
  templateId: TemplateId
  overridden: boolean
  finalized: boolean
  songs: Record<CppSlot, string>
  modes: Record<CppSlot, 'new' | ''>
  /** A finalized liturgy (the saved record) exists for this date. */
  saved: boolean
}
export interface Registration { date: string; slot: CppSlot; title: string; mode: 'new' | 'reintroduced'; status: string; detail: string | null; previousTitle: string | null }

const modeField = (slot: CppSlot) => (slot + 'Mode') as `${CppSlot}Mode`

type DraftRow = { service_date: string; template_id: string; template_overridden: boolean; status: string; draft_data: unknown }
type LiturgyRow = { service_date: string; template_id: string; cpp_song_1: string | null; cpp_song_2: string | null; songs: unknown }

export function serviceFrom(date: string, draft: DraftRow | undefined, saved: LiturgyRow | undefined): CppService {
  const values = (draft?.draft_data ?? {}) as Record<string, string>
  const savedSongs = (saved?.songs ?? {}) as Record<string, string>
  const finalized = draft ? draft.status === 'finalized' : !!saved
  // A finalized date shows its saved record; an open draft shows the draft as it is now.
  const source = finalized && saved ? savedSongs : values
  return {
    date,
    templateId: ((draft?.template_id ?? saved?.template_id) as TemplateId) ?? detectTemplate(date),
    overridden: !!draft?.template_overridden,
    finalized,
    saved: !!saved,
    songs: { cppSong1: (source.cppSong1 ?? (finalized ? saved?.cpp_song_1 : '') ?? '').trim(), cppSong2: (source.cppSong2 ?? (finalized ? saved?.cpp_song_2 : '') ?? '').trim() },
    modes: { cppSong1: source.cppSong1Mode === 'new' ? 'new' : '', cppSong2: source.cppSong2Mode === 'new' ? 'new' : '' },
  }
}

export async function loadCpp(dates: string[]): Promise<{ services: CppService[]; history: CppService[]; registrations: Registration[] }> {
  if (!supabase) return { services: dates.map((d) => serviceFrom(d, undefined, undefined)), history: [], registrations: [] }
  const [drafts, liturgies, regs] = await Promise.all([
    supabase.from('liturgy_drafts').select('service_date, template_id, template_overridden, status, draft_data').in('service_date', dates),
    supabase.from('liturgies').select('service_date, template_id, cpp_song_1, cpp_song_2, songs').eq('template_id', 'cpp').order('service_date', { ascending: false }).limit(60),
    supabase.from('cpp_song_registrations').select('service_date, slot, title, mode, status, detail, previous_title'),
  ])
  if (drafts.error || liturgies.error) throw new Error('Could not load the CPP liturgies.')
  const d = new Map((drafts.data as DraftRow[]).map((r) => [r.service_date, r]))
  const l = new Map((liturgies.data as LiturgyRow[]).map((r) => [r.service_date, r]))
  return {
    services: dates.map((date) => serviceFrom(date, d.get(date), l.get(date))),
    history: (liturgies.data as LiturgyRow[]).filter((r) => !dates.includes(r.service_date) || d.get(r.service_date)?.status === 'finalized').map((r) => serviceFrom(r.service_date, undefined, r)),
    // Before the registration table exists (or if it can't be read) nothing is shown as registered.
    registrations: regs.error ? [] : (regs.data ?? []).map((r) => ({ date: r.service_date, slot: r.slot as CppSlot, title: r.title, mode: r.mode as Registration['mode'], status: r.status, detail: r.detail, previousTitle: r.previous_title })),
  }
}

/**
 * Follows changes to drafts, finalized liturgies and registrations (another planner choosing a
 * song, finalizing, or a registration finishing) through one Realtime channel for the module.
 */
export function useCppChanges(onChange: () => void) {
  const latest = useRef(onChange)
  useEffect(() => {
    latest.current = onChange
  })
  useEffect(() => {
    if (!supabase) return
    let timer: number | undefined
    const fire = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => latest.current(), 400)
    }
    const channel = supabase.channel('song-suggestion-cpp')
    for (const table of ['liturgy_drafts', 'liturgies', 'cpp_song_registrations']) channel.on('postgres_changes' as never, { event: '*', schema: 'public', table } as never, fire)
    channel.subscribe()
    return () => {
      window.clearTimeout(timer)
      void supabase?.removeChannel(channel)
    }
  }, [])
}

export type PlaceResult = { ok: true } | { ok: false; reason: 'occupied'; current: string } | { ok: false; reason: 'finalized' | 'template' | 'duplicate' | 'conflict' | 'error'; message: string }

/**
 * Puts a song into a CPP slot of the date's shared draft, the way typing it in Liturgy Planning
 * would. Re-reads the draft first; never replaces a filled slot unless `replace` names the value
 * the person agreed to replace, and the field revision check rejects a change made meanwhile.
 */
export async function placeSong(date: string, slot: CppSlot, title: string, mode: 'new' | '', replace?: string): Promise<PlaceResult> {
  if (!supabase) return { ok: false, reason: 'error', message: 'Not available here.' }
  const editor = readEditorName() ?? 'Song Suggestion'
  const { data, error } = await supabase.rpc('open_liturgy_draft', { p_date: date, p_template: detectTemplate(date) })
  if (error || !data) return { ok: false, reason: 'error', message: 'Could not open the liturgy draft. Check the connection and try again.' }
  const draft = data as unknown as { template_id: string; status: string; draft_data: Record<string, string>; field_versions: Record<string, number> }
  if (draft.status === 'finalized') return { ok: false, reason: 'finalized', message: 'This liturgy is finalized. Reopen it in Liturgy Planning to change its songs.' }
  if (draft.template_id !== 'cpp') return { ok: false, reason: 'template', message: 'This Sunday uses a different service template, so it has no CPP songs.' }
  const current = (draft.draft_data?.[slot] ?? '').trim()
  if (current && normalizeTitle(current) === normalizeTitle(title) && (draft.draft_data?.[modeField(slot)] ?? '') === mode) return { ok: true }
  if (current && current !== replace) return { ok: false, reason: 'occupied', current }
  const other = CPP_SLOTS.find((s) => s !== slot)!
  if (titleKey(draft.draft_data?.[other] ?? '') === titleKey(title)) return { ok: false, reason: 'duplicate', message: 'This song is already the other CPP song.' }
  const set = async (field: string, value: string) => {
    const r = await supabase!.rpc('set_liturgy_field', { p_date: date, p_field: field, p_value: value, p_base_rev: Number(draft.field_versions?.[field] ?? 0), p_editor: editor })
    if (r.error) return 'error'
    const out = r.data as unknown as { ok: boolean; reason?: string }
    return out.ok ? 'ok' : out.reason === 'finalized' ? 'finalized' : 'conflict'
  }
  // Mode first, so the form never shows a new song's free text as an unknown SongList title.
  if ((draft.draft_data?.[modeField(slot)] ?? '') !== mode) {
    const m = await set(modeField(slot), mode)
    if (m !== 'ok') return { ok: false, reason: m === 'finalized' ? 'finalized' : m === 'conflict' ? 'conflict' : 'error', message: m === 'conflict' ? 'Someone changed this CPP song just now. Review it and try again.' : 'Could not update the liturgy draft.' }
  }
  const r = await set(slot, title)
  if (r === 'ok') return { ok: true }
  return { ok: false, reason: r === 'finalized' ? 'finalized' : r === 'conflict' ? 'conflict' : 'error', message: r === 'conflict' ? 'Someone changed this CPP song just now. Review it and try again.' : 'Could not update the liturgy draft.' }
}

/** A suggested song's SongList title, when the song is already registered (a reintroduction). */
export function listedTitle(title: string, songs: readonly Song[]): string | null {
  const key = titleKey(title)
  return songs.find((s) => titleKey(s.title) === key)?.title ?? null
}

/**
 * After a CPP liturgy is finalized and saved: register its new songs in the official SongList,
 * then keep each new song's submitted YouTube recording as its preferred recording (never
 * replacing one that already exists).
 */
export async function registerFinalizedCpp(date: string, values: Record<string, string>, suggestions: readonly Suggestion[] = []): Promise<RegistrationResult[]> {
  const songs: RegisterSong[] = CPP_SLOTS.flatMap((slot) => {
    const title = (values[slot] ?? '').trim()
    return title ? [{ slot, title, mode: values[modeField(slot)] === 'new' ? ('new' as const) : ('reintroduced' as const) }] : []
  })
  if (!songs.length) return []
  const list = suggestions.length ? suggestions : await fetchSuggestions().then((r) => r.suggestions).catch(() => [])
  const ids: Partial<Record<CppSlot, string>> = {}
  for (const s of songs) {
    const match = list.find((x) => titleKey(x.title) === titleKey(s.title) && x.id && !x.schedule)
    if (match?.id) ids[s.slot] = match.id
  }
  const results = await registerCpp(date, songs, ids)
  for (const r of results) {
    if (r.status !== 'registered') continue
    const s = list.find((x) => titleKey(x.title) === titleKey(r.title) && x.videoId)
    const listTitle = r.title.toUpperCase()
    if (!s?.videoId || !supabase) continue
    const existing = await supabase.from('song_recordings').select('song_key').eq('song_key', songKey(listTitle)).maybeSingle()
    if (existing.error || existing.data) continue
    const info = await videoInfo(s.videoId).catch(() => ({ id: s.videoId!, title: '', channel: '', thumbnail: null }))
    await saveRecording(listTitle, info).catch(() => {})
  }
  return results
}
