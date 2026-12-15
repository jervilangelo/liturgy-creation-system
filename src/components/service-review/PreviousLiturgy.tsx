import { CalendarX } from 'lucide-react'
import { TEMPLATES } from '../../config/templates'
import type { SavedLiturgy } from '../../services/liturgyRepository'
import { formatServiceDate } from '../../utils/dateUtils'
import { renderLiturgy } from '../../utils/formatLiturgy'
import { LiturgyPreview } from '../LiturgyPreview'

const stamp = (iso: string) =>
  new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(iso))

/** The finalized liturgy for the reviewed Sunday, read-only, rendered exactly as it was copied. */
export function PreviousLiturgy({ date, liturgy, loading }: { date: string; liturgy: SavedLiturgy | null; loading: boolean }) {
  const template = liturgy ? TEMPLATES[liturgy.templateId] : null
  return (
    <section aria-labelledby="sr-liturgy-heading" className="rounded-lg border border-line bg-surface">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b border-rule px-4 py-3.5 sm:px-5">
        <h2 id="sr-liturgy-heading" className="text-base font-semibold">
          Sunday liturgy
        </h2>
        {template && <span className="text-[13px] text-muted">{template.name}</span>}
      </div>
      <div className="px-4 py-4 sm:px-5">
        {loading ? (
          <div className="space-y-2" aria-hidden="true">
            {Array.from({ length: 8 }, (_, i) => (
              <div key={i} className="h-4 rounded bg-raised" style={{ width: `${55 + ((i * 17) % 40)}%` }} />
            ))}
          </div>
        ) : liturgy && template ? (
          <>
            <LiturgyPreview
              blocks={renderLiturgy(template, liturgy.date, { ...liturgy.songs, ...liturgy.passages, ...liturgy.assignments })}
            />
            <p className="mt-4 text-[12px] text-muted">
              Finalized liturgy · saved {stamp(liturgy.updatedAt)}. Read-only here; edit it in Liturgy Planning.
            </p>
          </>
        ) : (
          <div className="flex flex-col items-start gap-2 py-6 text-sm text-muted">
            <CalendarX aria-hidden="true" className="size-5 text-faint" strokeWidth={1.75} />
            <p className="text-ink">No finalized liturgy for {formatServiceDate(date)}.</p>
            <p>It appears here once the liturgy for this Sunday is saved in Liturgy Planning.</p>
          </div>
        )}
      </div>
    </section>
  )
}
