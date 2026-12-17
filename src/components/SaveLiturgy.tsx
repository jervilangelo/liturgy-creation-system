import { CircleAlert, CircleCheck, Lock, RefreshCw, Save } from 'lucide-react'
import { displaySongTitle } from '../../shared/songs'
import type { SavedLiturgy } from '../services/liturgyRepository'
import { primaryButton, secondaryButton } from './ActionButtons'

interface Props {
  record: SavedLiturgy | null
  /** True when the form differs from the saved liturgy. */
  dirty: boolean
  missing: number
  saving: boolean
  syncing: boolean
  /** True while the saved liturgy for this date is still being looked up. */
  loading: boolean
  loadError: string | null
  onSave: () => void
  schedule: { status: 'pending' | 'success' | 'failed'; detail?: string } | null
  onRetrySchedule: () => void
  onRetrySync: () => void
  /** Shared drafts: the liturgy is finalized and locked for everyone. */
  finalized?: { by: string | null; at: string | null } | null
  onReopen?: () => void
}

const stamp = (iso: string) =>
  new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Manila',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(iso))

export function SaveLiturgy({ record, dirty, missing, saving, syncing, loading, loadError, onSave, onRetrySync, schedule, onRetrySchedule, finalized, onReopen }: Props) {
  return (
    <section aria-labelledby="save-heading" className="rounded-lg border border-line bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="save-heading" className="text-base font-semibold">
          Save liturgy
        </h2>
        {record && (
          <p className="text-[13px] text-muted">
            Saved {stamp(record.createdAt)}
            {record.updatedAt !== record.createdAt && <> · Updated {stamp(record.updatedAt)}</>}
          </p>
        )}
      </div>
      <p className="mt-1 text-sm text-muted">
        {loading
          ? loadError
            ? `Could not check saved liturgies: ${loadError}`
            : 'Checking for a saved liturgy for this date…'
          : record
          ? dirty
            ? 'This form has changes that are not saved yet.'
            : 'The saved liturgy matches this form.'
          : 'Save the finalized liturgy for this date. Saving also updates Last Sung in the SongList.'}
      </p>

      {record && <SyncResult record={record} syncing={syncing} onRetry={onRetrySync} />}

      {record && record.reconciliation.length > 0 && (
        <div className="mt-4 rounded-md border border-notice-line bg-notice-bg px-3 py-2.5 text-[13px] text-notice-ink">
          <p className="font-medium">Check Last Sung for songs removed from this liturgy</p>
          <p className="mt-0.5">
            {record.reconciliation.map(displaySongTitle).join(', ')} {record.reconciliation.length === 1 ? 'was' : 'were'} recorded for this
            date earlier. Their Last Sung dates were not changed back automatically; correct them in the sheet if needed.
          </p>
        </div>
      )}

      {schedule && (
        <div role="status" className="mt-2 text-[13px] text-muted">
          {schedule.status === 'failed' ? (
            <div className="rounded-md border border-notice-line bg-notice-bg px-3 py-2.5 text-notice-ink">
              <p>Liturgy saved. Schedule workbook could not be updated. {schedule.detail}</p>
              <button type="button" onClick={onRetrySchedule} className={`${secondaryButton} mt-3`}>
                <RefreshCw aria-hidden="true" className="size-3.5" strokeWidth={2} />
                Retry schedule update
              </button>
            </div>
          ) : schedule.status === 'pending' ? 'Updating schedule workbook…' : 'Schedule workbook updated.'}
        </div>
      )}
      {finalized && (
        <div className="mt-4 flex flex-col gap-3 rounded-md bg-raised px-3 py-2.5 text-[13px] sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-start gap-2 text-ink">
            <Lock aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-muted" strokeWidth={2} />
            <span>
              Finalized{finalized.by ? ` by ${finalized.by}` : ''}
              {finalized.at ? `, ${stamp(finalized.at)}` : ''}. Editing is locked for everyone.
            </span>
          </p>
          {onReopen && (
            <button type="button" onClick={onReopen} className={`${secondaryButton} shrink-0`}>
              Reopen to Revise
            </button>
          )}
        </div>
      )}

      {!finalized && (
      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
        <button type="button" onClick={onSave} disabled={saving || loading} className={`${primaryButton} w-full disabled:opacity-60 sm:w-auto`}>
          <Save aria-hidden="true" className="size-4" strokeWidth={1.75} />
          {record ? 'Save Changes' : 'Save Liturgy'}
        </button>
        {missing > 0 && (
          <p className="text-[13px] text-muted">
            {missing === 1 ? '1 field needs' : `${missing} fields need`} a value before saving.
          </p>
        )}
      </div>
      )}
    </section>
  )
}

function SyncResult({ record, syncing, onRetry }: { record: SavedLiturgy; syncing: boolean; onRetry: () => void }) {
  const { sync } = record
  if (sync.status === 'synced') {
    return (
      <div role="status" className="mt-4 flex gap-2.5 rounded-md bg-raised px-3 py-2.5 text-[13px]">
        <CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success" strokeWidth={2} />
        <div>
          <p className="font-medium text-ink">Liturgy saved successfully.</p>
          <p className="mt-0.5 text-muted">
            Google Sheets Last Sung dates have been synchronized{sync.syncedAt ? ` (${stamp(sync.syncedAt)})` : ''}.
          </p>
        </div>
      </div>
    )
  }

  const attention = sync.status === 'attention'
  return (
    <div role="status" className="mt-4 rounded-md border border-notice-line bg-notice-bg px-3 py-2.5 text-[13px] text-notice-ink">
      <div className="flex gap-2.5">
        <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" strokeWidth={2} />
        <div className="min-w-0 flex-1">
          <p className="font-medium">
            {attention
              ? 'Liturgy saved. Some songs could not be updated in Google Sheets.'
              : 'Liturgy saved. Google Sheets synchronization pending.'}
          </p>
          {attention ? (
            <ul className="mt-0.5 space-y-0.5">
              {sync.ambiguous?.map((t) => <li key={t}>{displaySongTitle(t)}: more than one row has this title.</li>)}
              {sync.notFound?.map((t) => <li key={t}>{displaySongTitle(t)}: no longer in the SongList.</li>)}
            </ul>
          ) : (
            sync.message && <p className="mt-0.5">{sync.message}</p>
          )}
        </div>
      </div>
      <button type="button" onClick={onRetry} disabled={syncing} className={`${secondaryButton} mt-3`}>
        <RefreshCw aria-hidden="true" className={`size-3.5 ${syncing ? 'animate-spin' : ''}`} strokeWidth={2} />
        {syncing ? 'Syncing…' : 'Retry Sync'}
      </button>
    </div>
  )
}
