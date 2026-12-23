import { ExternalLink, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { YouTubePlayer, type PlayerHandle, type PlayerProblem } from '../components/song/YouTubePlayer'
import { videoInfo } from '../services/youtube'

const PROBLEM_TEXT: Record<PlayerProblem, string> = {
  unavailable: 'This video is private, removed or not available in this region.',
  not_embeddable: 'The owner of this video doesn’t allow it to be played inside other sites.',
  invalid: 'That isn’t a playable YouTube video.',
  load: 'The YouTube player could not be loaded. Check the connection and try again.',
  playback: 'YouTube couldn’t play this video here.',
}

export interface PreviewItem { key: string; title: string; videoId: string }

/**
 * The module's one YouTube player (Song Preview's component): choosing another song changes the
 * video in place, so only one ever plays. Playback starts only from a person's click; leaving the
 * module, signing out, hiding the tab or closing the panel stops it.
 */
export function PreviewPanel({ item, onClose }: { item: PreviewItem; onClose: () => void }) {
  const player = useRef<PlayerHandle>(null)
  const [problem, setProblem] = useState<PlayerProblem | null>(null)
  const [info, setInfo] = useState<{ id: string; channel: string; title: string } | null>(null)

  useEffect(() => {
    player.current?.show(item.videoId, true)
    let live = true
    videoInfo(item.videoId).then((v) => live && setInfo({ id: item.videoId, channel: v.channel, title: v.title }), () => {})
    return () => {
      live = false
    }
  }, [item.videoId, item.key])
  useEffect(() => {
    const handle = player.current
    const hide = () => document.hidden && handle?.pause()
    document.addEventListener('visibilitychange', hide)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      handle?.stop()
    }
  }, [])
  const meta = info?.id === item.videoId ? info : null

  return (
    <aside className="ss-player" aria-label={`Preview: ${item.title}`}>
      <header>
        <div>
          <h3>{item.title}</h3>
          <p className="ss-muted">{meta ? `${meta.title}${meta.channel ? ' · ' + meta.channel : ''}` : 'YouTube'}</p>
        </div>
        <button type="button" className="ss-icon" aria-label="Close preview" onClick={() => { player.current?.stop(); onClose() }}><X size={17} /></button>
      </header>
      <div className="ss-frame">
        <YouTubePlayer ref={player} onProblem={setProblem} />
      </div>
      {problem && <p className="ss-error" role="alert">{PROBLEM_TEXT[problem]}</p>}
      <a className="ss-external" href={`https://www.youtube.com/watch?v=${item.videoId}`} target="_blank" rel="noopener noreferrer">
        Open on YouTube <ExternalLink size={13} aria-hidden="true" />
      </a>
    </aside>
  )
}
