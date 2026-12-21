import { ArrowLeft, Blocks, ExternalLink } from 'lucide-react'
import { primaryButton, secondaryButton } from '../components/ActionButtons'
import { Header } from '../components/Header'
import { useEffect, useState } from 'react'
import { navigate } from '../lib/router'
import { loadResources } from '../resources/api'

/** Shown in place of Kids Ministry while it is a work in progress. Loads only its spreadsheet link. */
export default function KidsComingSoon({ onSignOut }: { onSignOut: () => void }) {
  // The spreadsheet link comes from the signed-in Resources directory, never the public bundle.
  // Opening it needs Google access to the sheet. Until it arrives, the button opens Resources.
  const [spreadsheet, setSpreadsheet] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    loadResources().then((list) => live && setSpreadsheet(list.find((r) => r.id === 'kids-schedule')?.url ?? null), () => {})
    return () => {
      live = false
    }
  }, [])
  return (
    <div className="workspace min-h-dvh">
      <Header module="kids" onSignOut={onSignOut} />
      <main className="mx-auto grid w-full max-w-6xl place-items-center px-4 py-16 sm:px-6">
        <section
          aria-labelledby="kids-wip-heading"
          className="w-full max-w-md rounded-2xl border border-line bg-surface p-8 text-center shadow-[var(--card-shadow)]"
        >
          <span className="mx-auto grid size-12 place-items-center rounded-xl bg-accent-soft text-accent">
            <Blocks aria-hidden="true" size={24} strokeWidth={1.75} />
          </span>
          <p className="mt-5 text-xs font-semibold uppercase tracking-wide text-muted">Work in progress</p>
          <h2 id="kids-wip-heading" className="mt-1 text-xl font-semibold tracking-tight">Kids Ministry is coming soon</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Sunday School schedules, teaching resources, posters, and the monthly budget will be available here once the
            module is ready. Until then, keep using the Kids Ministry Google Spreadsheet.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            {spreadsheet ? (
              <a className={primaryButton} href={spreadsheet} target="_blank" rel="noopener noreferrer">
                <ExternalLink aria-hidden="true" size={16} /> Open Kids Ministry Spreadsheet
              </a>
            ) : (
              <button type="button" className={primaryButton} onClick={() => navigate('resources')}>
                <ExternalLink aria-hidden="true" size={16} /> Open Kids Ministry Spreadsheet
              </button>
            )}
            <button type="button" className={secondaryButton} onClick={() => navigate('planning')}>
              <ArrowLeft aria-hidden="true" size={16} /> Back to Liturgy Planning
            </button>
          </div>
        </section>
      </main>
    </div>
  )
}
