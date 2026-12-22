import { referenceProblem } from '../../shared/referenceCheck'
import { useRef, type FocusEvent, type ReactNode } from 'react'
import type { Activity } from '../collab/useSharedDraft'
import type { Conflict } from '../collab/draftState'
import { ConflictNotice } from './collab/CollabStatus'
import { FIELDS } from '../config/templates'
import type { SongLibrary } from '../hooks/useSongLibrary'
import type { FieldId, FieldValues, LiturgyTemplate, TemplateBlock } from '../types/liturgy'
import { isGuestPreacher, isNewSong, songModeField } from '../utils/fieldValues'
import { FieldInput } from './FieldInput'
import { ScriptureViewer } from './scripture/ScriptureViewer'
import { SongListStatus } from './SongListStatus'
import { SongSelect } from './SongSelect'

interface Props {
  template: LiturgyTemplate
  values: FieldValues
  library: SongLibrary
  /** Fields to mark as blocking the save. */
  invalid: ReadonlySet<FieldId>
  onChange: (id: FieldId, value: string) => void
  onClear: (id: FieldId) => void
  /** Rendered after the service assignments (the Save section). */
  footer?: ReactNode
  /** Live collaboration (production): who is in which field, conflicts, focus reporting. */
  collab?: {
    activityByField: Record<string, { name: string; activity: Activity }[]>
    conflicts: Record<string, Conflict>
    resolveConflict: (field: string, choice: 'mine' | 'theirs') => void
    setFocus: (field: string | null, activity?: Activity) => void
  }
  /** Locks every input (finalized liturgy). */
  locked?: boolean
  /** Balanced rotation: unavailable members, suggestions and conflicts per field, and its toolbar. */
  assist?: {
    unavailable: (id: FieldId) => ReadonlySet<string> | undefined
    note: (id: FieldId) => ReactNode
    toolbar: ReactNode
  }
  /** Extra notes under particular fields (for example the creed history). */
  notes?: Partial<Record<FieldId, ReactNode>>
}

/** A warning under a Scripture field when the reference is clearly wrong; it never blocks saving. */
function ReferenceWarning({ value }: { value: string }) {
  const problem = referenceProblem(value)
  return problem ? <p className="mt-1.5 text-[13px] text-notice-ink" role="status">{problem}</p> : null
}

function ActivityTag({ people }: { people?: { name: string; activity: Activity }[] }) {
  if (!people?.length) return null
  const first = people[0]
  const text = people.length > 1 ? `${first.name} and ${people.length - 1} more are here` : `${first.name} is ${first.activity}…`
  return (
    <span className="flex min-w-0 items-center gap-1.5 truncate text-[12px] font-medium text-accent">
      <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-accent" />
      <span className="truncate">{text}</span>
    </span>
  )
}

/**
 * Renders the editable fields in the same order and paragraphs as the liturgy itself.
 * Fixed elements appear as quiet, non-editable rows so the sequence stays legible.
 */
export function LiturgyForm({ template, values, library, invalid, onChange, onClear, footer, collab, locked = false, assist, notes }: Props) {
  const worship = template.blocks.filter((b) => !b.assignments && !b.cpp)
  const cpp = template.blocks.filter((b) => b.cpp)
  const assignments = template.blocks.filter((b) => b.assignments)

  /** Reports focus for presence (once per field, not per keystroke) and shows conflicts. */
  const live = (id: FieldId, activity: Activity, children: ReactNode) => {
    const conflict = collab?.conflicts[id]
    return (
      <div
        key={id}
        className="liturgy-field"
        onFocusCapture={() => collab?.setFocus(id, activity)}
        onBlurCapture={(e: FocusEvent<HTMLDivElement>) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) collab?.setFocus(null)
        }}
      >
        {children}
        {conflict && (
          <ConflictNotice
            value={values[id] ?? ''}
            theirs={conflict.theirs}
            editor={conflict.editor}
            onMine={() => collab?.resolveConflict(id, 'mine')}
            onTheirs={() => collab?.resolveConflict(id, 'theirs')}
          />
        )}
      </div>
    )
  }
  const tag = (id: FieldId) => <ActivityTag people={collab?.activityByField[id]} />

  // CPP songs: each field remembers its other mode's input, so switching back restores it.
  const stash = useRef<Record<string, string>>({})
  const setMode = (id: FieldId, next: 'new' | '') => {
    const modeId = songModeField(id)!
    const current = isNewSong(id, values) ? 'new' : ''
    if (current === next) return
    stash.current[id + current] = values[id] ?? ''
    if (next) onChange(modeId, next)
    else onClear(modeId)
    const restored = stash.current[id + next] ?? ''
    if (restored !== (values[id] ?? '')) {
      if (restored) onChange(id, restored)
      else onClear(id)
    }
  }
  const modeSwitch = (id: FieldId, hint?: string) => (
    <div role="radiogroup" aria-label={`${hint ?? 'Song'} type`} className="cpp-mode">
      {(
        [
          ['', 'Reintroduced Song'],
          ['new', 'New Song'],
        ] as const
      ).map(([mode, label]) => (
        <button
          key={label}
          type="button"
          role="radio"
          aria-checked={(isNewSong(id, values) ? 'new' : '') === mode}
          disabled={locked}
          onClick={() => setMode(id, mode)}
        >
          {label}
        </button>
      ))}
    </div>
  )

  const renderBlock = (block: TemplateBlock, key: number) => (
    <div key={key} className="space-y-4">
      {block.lines.map((line, i) => {
        if (line.type === 'date') return null
        if (line.type === 'fixed') {
          return (
            <div
              key={i}
              className="flex items-center justify-between gap-3 rounded-md bg-raised px-3 py-2.5 text-sm text-muted"
            >
              <span>{line.text}</span>
              <span className="text-xs text-faint">Fixed</span>
            </div>
          )
        }
        const field = FIELDS[line.field]
        const common = {
          value: values[line.field] ?? '',
          invalid: invalid.has(line.field),
          onChange: (v: string) => onChange(line.field, v),
          onClear: () => onClear(line.field),
        }
        if (field.kind === 'song' && songModeField(line.field) && isNewSong(line.field, values)) {
          return live(
            line.field,
            'editing',
            <>
              {modeSwitch(line.field, field.hint)}
              <div className="cpp-swap" key="new">
                <FieldInput
                  field={{ ...field, kind: 'text', placeholder: 'Enter new song title...' }}
                  label={line.label}
                  action={tag(line.field)}
                  {...common}
                />
              </div>
            </>,
          )
        }
        return field.kind === 'song' ? (
          live(
            line.field,
            'selecting a song',
            <>
            {songModeField(line.field) && modeSwitch(line.field, field.hint)}
            <SongSelect
              id={`field-${line.field}`}
              label={line.label}
              hint={field.hint}
              role={field.role}
              library={library}
              action={tag(line.field)}
              {...common}
            />
            </>,
          )
        ) : (
          <div key={line.field}>
            {live(
              line.field,
              field.kind === 'select' ? 'selecting' : 'editing',
            <FieldInput
              field={field}
              label={line.label}
              {...common}
              unavailable={assist?.unavailable(line.field)}
              note={<>{assist?.note(line.field)}{notes?.[line.field]}{field.scripture && <ReferenceWarning value={common.value} />}</>}
              action={
                <span className="flex min-w-0 items-center gap-2">
                  {tag(line.field)}
                  {field.scripture && <ScriptureViewer reference={common.value} context={line.label} />}
                </span>
              }
              onClear={() => {
                onClear(line.field)
                if (line.field === 'preacher') onClear('guestPreacher')
              }}
            />,
            )}
            {line.field === 'preacher' && isGuestPreacher(values) && (
              <div className="mt-4">
                {live(
                  'guestPreacher',
                  'editing',
                <FieldInput
                  field={FIELDS.guestPreacher}
                  label="Guest preacher's name and title"
                  value={values.guestPreacher ?? ''}
                  invalid={invalid.has('guestPreacher')}
                  onChange={(v) => onChange('guestPreacher', v)}
                  onClear={() => onClear('guestPreacher')}
                  action={tag('guestPreacher')}
                />,
                )}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )

  return (
    <>
      <section aria-labelledby="worship-heading" className="rounded-lg border border-line bg-surface p-4 sm:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <h2 id="worship-heading" className="text-base font-semibold">
            Order of worship
          </h2>
          <SongListStatus library={library} />
        </div>
        <p className="mt-1 text-sm text-muted">Songs from the SongList and Scripture passages, in service order.</p>
        <fieldset disabled={locked} className="mt-5 divide-y divide-rule">
          {worship.map((block, i) => (
            <div key={i} className="py-5 first:pt-0 last:pb-0">
              {renderBlock(block, i)}
            </div>
          ))}
        </fieldset>
      </section>

      <section aria-labelledby="assignments-heading" className="rounded-lg border border-line bg-surface p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <h2 id="assignments-heading" className="text-base font-semibold">
            Service assignments
          </h2>
          {assist?.toolbar}
        </div>
        {/* Only the fields lock when finalized; Availability stays open. */}
        <fieldset disabled={locked} className="mt-5">
          {assignments.map(renderBlock)}
        </fieldset>
      </section>

      {cpp.length > 0 && (
        <section aria-labelledby="cpp-heading" className="rounded-lg border border-line bg-surface p-4 sm:p-5">
          <h2 id="cpp-heading" className="text-base font-semibold">
            Congregational Prayer and Praise
          </h2>
          <p className="mt-1 text-sm text-muted">Second Sunday only. Added after the service assignments.</p>
          {/* The section heading stands in for the block's fixed title line. */}
          <fieldset disabled={locked} className="mt-5">
            {cpp.map((b, i) => renderBlock({ ...b, lines: b.lines.filter((l) => l.type !== 'fixed') }, i))}
          </fieldset>
        </section>
      )}

      {footer}
    </>
  )
}
