import { RefreshCw } from 'lucide-react'
import type { SongLibrary } from '../hooks/useSongLibrary'

const time = (iso: string) =>
  new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Manila',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(iso))

/** One quiet line: where the song list came from and when, with a manual refresh. */
export function SongListStatus({ library }: { library: SongLibrary }) {
  const { status, syncedAt, songs, refreshing } = library
  let text: string
  let tone = 'text-muted'
  if (status === 'live' && syncedAt) text = `${songs.length} songs · SongList synced ${time(syncedAt)}`
  else if (status === 'cached' && syncedAt) {
    text = `Live SongList unavailable. Showing saved copy from ${time(syncedAt)}.`
    tone = 'text-notice-ink'
  } else if (status === 'error') {
    text = 'Could not load the SongList.'
    tone = 'text-danger'
  } else text = 'Loading SongList…'

  return (
    <div className={`flex items-center gap-1.5 text-[13px] ${tone}`} role="status" aria-live="polite">
      <span>{text}</span>
      <button
        type="button"
        onClick={() => library.refresh({ force: true })}
        disabled={refreshing}
        aria-label="Refresh SongList"
        title="Refresh SongList"
        className="flex size-8 shrink-0 items-center justify-center rounded text-faint transition-colors hover:bg-raised hover:text-ink disabled:cursor-default"
      >
        <RefreshCw aria-hidden="true" className={`size-3.5 ${refreshing ? 'animate-spin' : ''}`} strokeWidth={2} />
      </button>
    </div>
  )
}
