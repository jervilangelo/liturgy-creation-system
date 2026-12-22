import { useEffect, useSyncExternalStore } from 'react'
import { normalizeTitle } from '../../shared/songs'
import type { VideoResult } from '../../shared/youtube'
import { readEditorName } from '../collab/identity'
import { supabase } from '../lib/supabase'
import { getAccessToken } from './auth'

/**
 * Song Preview's data: YouTube search and video checks through /api/youtube (the key stays on the
 * server), and preferred recordings shared by the workspace (Supabase: a video ID per song, with
 * its title and channel for display). Searches run only when asked, are remembered for this page,
 * and identical requests share one call.
 */
export type YouTubeError = Error & { code?: string }
const ENDPOINT = `${import.meta.env.BASE_URL}api/youtube`
const memo = new Map<string, Promise<unknown>>()

async function call<T>(params: Record<string, string>, signal?: AbortSignal): Promise<T> {
  const token = await getAccessToken()
  let res: Response
  try {
    res = await fetch(`${ENDPOINT}?${new URLSearchParams(params)}`, { headers: token ? { authorization: `Bearer ${token}` } : {}, signal })
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e
    throw Object.assign(new Error('Could not reach the server. Check the connection and try again.'), { code: 'network' })
  }
  const body = (await res.json().catch(() => ({}))) as T & { error?: string; code?: string }
  if (!res.ok) throw Object.assign(new Error(body.error ?? `YouTube request failed (${res.status}).`), { code: body.code ?? 'unavailable' })
  return body
}

export function searchYouTube(q: string): Promise<VideoResult[]> {
  const key = 'q:' + q.trim().toLowerCase()
  if (!memo.has(key)) {
    const p = call<{ items: VideoResult[] }>({ q: q.trim() }).then((r) => r.items)
    p.catch(() => memo.delete(key))
    memo.set(key, p)
  }
  return memo.get(key) as Promise<VideoResult[]>
}
export function videoInfo(id: string): Promise<VideoResult> {
  const key = 'v:' + id
  if (!memo.has(key)) {
    const p = call<VideoResult>({ id })
    p.catch(() => memo.delete(key))
    memo.set(key, p)
  }
  return memo.get(key) as Promise<VideoResult>
}

// ---- preferred recordings ----
export interface Recording { songKey: string; songTitle: string; videoId: string; videoTitle: string | null; channel: string | null; updatedAt: string; updatedBy: string | null }
const STALE_MS = 30 * 24 * 3600_000
let recordings: Map<string, Recording> = new Map()
let loaded = false
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((fn) => fn())
export const songKey = (title: string) => normalizeTitle(title).slice(0, 200)

async function loadRecordings() {
  if (!supabase) return
  const { data, error } = await supabase.from('song_recordings').select('song_key, song_title, video_id, video_title, channel_title, updated_at, updated_by')
  if (error) return
  recordings = new Map((data ?? []).map((r) => [r.song_key, { songKey: r.song_key, songTitle: r.song_title, videoId: r.video_id, videoTitle: r.video_title, channel: r.channel_title, updatedAt: r.updated_at, updatedBy: r.updated_by }]))
  loaded = true
  emit()
}
export function useRecordings() {
  useEffect(() => {
    if (!loaded) void loadRecordings()
  }, [])
  const map = useSyncExternalStore((fn) => (listeners.add(fn), () => listeners.delete(fn)), () => recordings)
  return { recordings: map, loaded }
}
/** A preferred recording's title and channel are refreshed from YouTube when over 30 days old. */
export async function freshRecording(r: Recording): Promise<Recording> {
  if (Date.now() - Date.parse(r.updatedAt) < STALE_MS) return r
  const info = await videoInfo(r.videoId).catch(() => null)
  if (!info) return r
  return saveRecording(r.songTitle, info).catch(() => r)
}
export async function saveRecording(songTitle: string, video: VideoResult): Promise<Recording> {
  if (!supabase) throw new Error('Not available')
  const row = { song_key: songKey(songTitle), song_title: songTitle.slice(0, 200), video_id: video.id, video_title: video.title.slice(0, 300) || null, channel_title: video.channel.slice(0, 200) || null, updated_by: readEditorName(), updated_at: new Date().toISOString() }
  const { error } = await supabase.from('song_recordings').upsert(row)
  if (error) throw new Error('The preferred recording could not be saved.')
  const r: Recording = { songKey: row.song_key, songTitle: row.song_title, videoId: row.video_id, videoTitle: row.video_title, channel: row.channel_title, updatedAt: row.updated_at, updatedBy: row.updated_by }
  recordings = new Map(recordings).set(r.songKey, r)
  emit()
  return r
}
export async function removeRecording(songTitle: string) {
  if (!supabase) throw new Error('Not available')
  const { error } = await supabase.from('song_recordings').delete().eq('song_key', songKey(songTitle))
  if (error) throw new Error('The preferred recording could not be removed.')
  recordings = new Map(recordings)
  recordings.delete(songKey(songTitle))
  emit()
}
