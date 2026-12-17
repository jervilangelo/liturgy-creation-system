import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Check, FileText, Images, Search } from 'lucide-react'
import { chordKey, sameSheet, type ChordIndex, type ChordSheet } from '../../../shared/chords'
import { secondaryButton } from '../ActionButtons'

const date = new Intl.DateTimeFormat('en-PH', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Asia/Manila' })
const sheetDetails = (sheet: ChordSheet) =>
  [
    sheet.single ? 'This file only' : sheet.files.length > 1 ? `${sheet.files.length} files as one sheet` : sheet.kind === 'pdf' ? 'PDF' : 'Scan',
    date.format(new Date(sheet.modifiedTime)),
    sheet.folder,
  ]
    .filter(Boolean)
    .join(' · ')

/** Choose which file in the chord folder belongs to a song. The choice is remembered. */
export function ChordPicker({
  open,
  song,
  index,
  suggested,
  current,
  onPick,
  onClose,
}: {
  open: boolean
  song: string
  index: ChordIndex
  suggested: ChordSheet[]
  current?: ChordSheet
  onPick: (sheet: ChordSheet) => void
  onClose: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const [query, setQuery] = useState('')
  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) {
      setQuery('')
      dialog.showModal()
    }
    if (!open && dialog.open) dialog.close()
  }, [open])
  const results = useMemo(() => {
    const q = chordKey(query)
    if (!q) return []
    return index.sheets.filter((s) => chordKey(s.name).includes(q) && !suggested.some((o) => sameSheet(o, s))).slice(0, 50)
  }, [query, index, suggested])

  const item = (sheet: ChordSheet) => (
    <li key={sheet.id + (sheet.single ? ' single' : '')}>
      <button type="button" aria-current={sameSheet(sheet, current) || undefined} onClick={() => onPick(sheet)}>
        {sheet.kind === 'pdf' ? <FileText aria-hidden="true" /> : <Images aria-hidden="true" />}
        <span>
          {sheet.name}
          <small>{sheetDetails(sheet)}</small>
        </span>
        {sameSheet(sheet, current) && <Check aria-label="Current" />}
      </button>
    </li>
  )
  return (
    <dialog
      ref={ref}
      className="chord-picker"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => e.target === ref.current && onClose()}
    >
      <h2 id={titleId}>Choose chord sheet</h2>
      <p>{song}</p>
      <label className="chord-search">
        <Search aria-hidden="true" />
        <input
          type="search"
          value={query}
          placeholder="Search the chord library"
          aria-label="Search the chord library"
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      <div className="chord-results">
        {suggested.length > 0 && (
          <>
            <h3>Matches</h3>
            <ul>{suggested.map(item)}</ul>
          </>
        )}
        {query.trim() && (
          <>
            <h3>Library</h3>
            {results.length ? <ul>{results.map(item)}</ul> : <p>No other chord sheets match “{query.trim()}”.</p>}
          </>
        )}
        {!suggested.length && !query.trim() && <p>Search by title to find the chord sheet for this song.</p>}
      </div>
      <div className="chord-picker-actions">
        <button type="button" className={secondaryButton} onClick={onClose}>
          Cancel
        </button>
      </div>
    </dialog>
  )
}
