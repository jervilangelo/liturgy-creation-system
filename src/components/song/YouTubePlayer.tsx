import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'

/* Minimal typing for the official YouTube IFrame Player API. */
interface YTPlayer {
  cueVideoById(id: string, start?: number): void
  loadVideoById(id: string, start?: number): void
  playVideo(): void
  pauseVideo(): void
  stopVideo(): void
  getPlayerState(): number
  destroy(): void
}
interface YTNamespace {
  Player: new (el: HTMLElement, opts: Record<string, unknown>) => YTPlayer
}
declare global {
  interface Window {
    YT?: YTNamespace
    onYouTubeIframeAPIReady?: () => void
  }
}

let api: Promise<YTNamespace> | null = null
/** Loads https://www.youtube.com/iframe_api once, on first use. */
function loadApi(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT)
  api ??= new Promise<YTNamespace>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      api = null
      reject(new Error('The YouTube player could not be loaded.'))
    }, 12_000)
    const previous = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = () => {
      previous?.()
      window.clearTimeout(timer)
      resolve(window.YT!)
    }
    const s = document.createElement('script')
    s.src = 'https://www.youtube.com/iframe_api'
    s.async = true
    s.onerror = () => {
      window.clearTimeout(timer)
      api = null
      s.remove()
      reject(new Error('The YouTube player could not be loaded. Check the connection and try again.'))
    }
    document.head.appendChild(s)
  })
  return api
}

export interface PlayerHandle {
  /** Cue (no sound) or play a video; playing is only ever started by a person's action. */
  show(id: string, play: boolean): void
  pause(): void
  stop(): void
  playing(): boolean
}
export type PlayerProblem = 'unavailable' | 'not_embeddable' | 'invalid' | 'load' | 'playback'
const PROBLEM: Record<number, PlayerProblem> = { 2: 'invalid', 5: 'playback', 100: 'unavailable', 101: 'not_embeddable', 150: 'not_embeddable' }

/** One reusable embedded YouTube player, 16:9, with YouTube's own controls and branding. */
export const YouTubePlayer = forwardRef<PlayerHandle, { onProblem: (p: PlayerProblem | null) => void; onPlaying?: (playing: boolean) => void }>(function YouTubePlayer({ onProblem, onPlaying }, ref) {
  const host = useRef<HTMLDivElement>(null)
  const player = useRef<YTPlayer | null>(null)
  const ready = useRef(false)
  const loading = useRef(false)
  const queued = useRef<{ id: string; play: boolean } | null>(null)
  const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'failed'>('idle')
  const problem = useRef(onProblem)
  const playing = useRef(onPlaying)
  useEffect(() => {
    problem.current = onProblem
    playing.current = onPlaying
  })

  const create = (id: string, play: boolean) => {
    queued.current = { id, play }
    if (player.current || loading.current) return
    loading.current = true
    setState('loading')
    loadApi().then((YT) => {
      loading.current = false
      if (!host.current) return
      const el = document.createElement('div')
      host.current.replaceChildren(el)
      player.current = new YT.Player(el, {
        videoId: id,
        width: '100%',
        height: '100%',
        playerVars: { rel: 0, playsinline: 1, modestbranding: 1, origin: location.origin },
        events: {
          onReady: () => {
            ready.current = true
            setState('ready')
            const q = queued.current
            if (q && q.play) player.current!.loadVideoById(q.id)
            else if (q && q.id !== id) player.current!.cueVideoById(q.id)
          },
          onError: (e: { data: number }) => problem.current(PROBLEM[e.data] ?? 'playback'),
          onStateChange: (e: { data: number }) => {
            if (e.data === 1) problem.current(null)
            playing.current?.(e.data === 1)
          },
        },
      })
    }, () => {
      loading.current = false
      setState('failed')
      problem.current('load')
    })
  }

  useImperativeHandle(ref, () => ({
    show(id, play) {
      problem.current(null)
      if (!player.current || !ready.current) return create(id, play)
      if (play) player.current.loadVideoById(id)
      else player.current.cueVideoById(id)
    },
    pause() {
      if (ready.current && player.current?.getPlayerState() === 1) player.current.pauseVideo()
    },
    stop() {
      if (ready.current) player.current?.stopVideo()
    },
    playing: () => ready.current && player.current?.getPlayerState() === 1,
  }))

  // The player is destroyed with the panel (signing out, leaving the workspace).
  useEffect(() => () => {
    player.current?.destroy()
    player.current = null
    ready.current = false
  }, [])

  return (
    <div className="yt-frame">
      <div ref={host} className="yt-host" />
      {state !== 'ready' && (
        <div className="yt-placeholder" role={state === 'loading' ? 'status' : undefined}>
          {state === 'loading' ? 'Loading YouTube player…' : state === 'failed' ? 'The YouTube player could not be loaded.' : 'Choose a song from the setlist or search YouTube.'}
        </div>
      )}
    </div>
  )
})
