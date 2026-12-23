import { ChevronDown, ChevronLeft, Search, X } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { books, chapterOf, matchesBook } from '../../utils/bible'
import { useWide } from '../../hooks/useWide'

const OT = books.slice(0, 39).map((b, i) => ({ name: b[0], chapters: b[1], index: i }))
const NT = books.slice(39).map((b, i) => ({ name: b[0], chapters: b[1], index: i + 39 }))
/** Chapter titles would need a licensed source; none of the configured providers offers one, so only numbers show. */

/**
 * "Hebrews 7 ⌄": opens the book and chapter navigator. On wide screens a three-column popover
 * (Old Testament, New Testament, chapters); on phones a sheet with Testament tabs, book search and
 * a chapter grid. Choosing a book keeps it open; choosing a chapter opens it.
 */
export function BookPicker({ reference, go }: { reference: string; go: (ref: string) => void }) {
  const current = chapterOf(reference)
  const [open, setOpen] = useState(false)
  const wide = useWide()
  const button = useRef<HTMLButtonElement>(null)
  const label = current ? `${current.name === 'Psalms' ? 'Psalm' : current.name} ${current.count === 1 ? '' : current.chapter}`.trim() : reference
  const close = (focus = true) => {
    setOpen(false)
    if (focus) button.current?.focus()
  }
  return (
    <div className="sr-picker">
      <button ref={button} type="button" className="sr-chip sr-chip-strong" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((o) => !o)} title="Choose a book and chapter">
        <span className="truncate">{label}</span>
        <ChevronDown size={15} aria-hidden="true" className="shrink-0" />
      </button>
      {open && (wide
        ? <Columns current={current?.index ?? 42} chapter={current?.chapter ?? 1} onPick={(ref) => { close(); go(ref) }} onClose={close} anchor={button} />
        : <Sheet current={current?.index ?? 42} chapter={current?.chapter ?? 1} onPick={(ref) => { close(); go(ref) }} onClose={close} />)}
    </div>
  )
}

const refFor = (index: number, chapter: number) => {
  const [name, count] = books[index]
  return count === 1 ? `${name} 1` : `${name} ${chapter}`
}

function useDismiss(ref: React.RefObject<HTMLElement | null>, onClose: (focus?: boolean) => void, anchor?: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const down = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node) && !anchor?.current?.contains(e.target as Node)) onClose(false)
    }
    const key = (e: KeyboardEvent) => e.key === 'Escape' && (e.stopPropagation(), onClose())
    document.addEventListener('pointerdown', down)
    document.addEventListener('keydown', key, true)
    return () => {
      document.removeEventListener('pointerdown', down)
      document.removeEventListener('keydown', key, true)
    }
  }, [ref, onClose, anchor])
}

function Columns({ current, chapter, onPick, onClose, anchor }: { current: number; chapter: number; onPick: (ref: string) => void; onClose: (focus?: boolean) => void; anchor: React.RefObject<HTMLButtonElement | null> }) {
  const [book, setBook] = useState(current)
  const panel = useRef<HTMLDivElement>(null)
  const title = useId()
  useDismiss(panel, onClose, anchor)
  // Opens scrolled to the current book and chapter.
  useLayoutEffect(() => {
    panel.current?.querySelectorAll<HTMLElement>('[aria-current="true"]').forEach((el) => el.scrollIntoView({ block: 'center' }))
    panel.current?.querySelector<HTMLElement>(`[data-book="${current}"]`)?.focus({ preventScroll: true })
  }, [current])
  useLayoutEffect(() => {
    panel.current?.querySelector('.sr-chapters')?.scrollTo({ top: 0 })
    if (book === current) panel.current?.querySelector<HTMLElement>('.sr-chapters [aria-current="true"]')?.scrollIntoView({ block: 'center' })
  }, [book, current])
  const count = books[book][1]
  const keys = (e: React.KeyboardEvent, list: 'book' | 'chapter') => {
    if (!['ArrowDown', 'ArrowUp'].includes(e.key)) return
    e.preventDefault()
    const items = [...(panel.current?.querySelectorAll<HTMLElement>(list === 'book' ? '[data-book]' : '[data-chapter]') ?? [])]
    const i = items.indexOf(document.activeElement as HTMLElement)
    items[Math.max(0, Math.min(items.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus()
  }
  const bookButton = (b: { name: string; index: number }) => (
    <button key={b.index} type="button" data-book={b.index} aria-current={b.index === current ? 'true' : undefined} aria-pressed={b.index === book}
      className="sr-book" onClick={() => (books[b.index][1] === 1 ? onPick(refFor(b.index, 1)) : setBook(b.index))} onKeyDown={(e) => keys(e, 'book')}>
      {b.name}
    </button>
  )
  return (
    <div ref={panel} className="sr-nav-pop" role="dialog" aria-labelledby={title}>
      <h2 id={title} className="sr-only">Choose a book and chapter</h2>
      <div className="sr-col">
        <p className="sr-col-head">Old Testament</p>
        <div className="sr-col-list">{OT.map(bookButton)}</div>
      </div>
      <div className="sr-col">
        <p className="sr-col-head">New Testament</p>
        <div className="sr-col-list">{NT.map(bookButton)}</div>
      </div>
      <div className="sr-col sr-col-chapters">
        <p className="sr-col-head">{books[book][0]} <span>{count} {count === 1 ? 'chapter' : 'chapters'}</span></p>
        <div className="sr-col-list sr-chapters">
          {Array.from({ length: count }, (_, i) => i + 1).map((c) => (
            <button key={c} type="button" data-chapter={c} className="sr-chapter-row" aria-current={book === current && c === chapter ? 'true' : undefined}
              onClick={() => onPick(refFor(book, c))} onKeyDown={(e) => keys(e, 'chapter')}>
              <span className="sr-chapter-book">{books[book][0] === 'Psalms' ? 'Psalm' : books[book][0]}</span> <strong>{c}</strong>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

function Sheet({ current, chapter, onPick, onClose }: { current: number; chapter: number; onPick: (ref: string) => void; onClose: (focus?: boolean) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [testament, setTestament] = useState<'ot' | 'nt'>(current >= 39 ? 'nt' : 'ot')
  const [book, setBook] = useState<number | null>(null)
  const [q, setQ] = useState('')
  useEffect(() => {
    dialog.current?.showModal()
  }, [])
  useLayoutEffect(() => {
    dialog.current?.querySelector<HTMLElement>('[aria-current="true"]')?.scrollIntoView({ block: 'center' })
  }, [book, testament])
  const list = q.trim() ? books.map((b, i) => ({ name: b[0], index: i })).filter((b) => matchesBook(b.index, q)) : (testament === 'ot' ? OT : NT)
  return (
    <dialog ref={dialog} className="sr-sheet" aria-label="Choose a book and chapter" onCancel={(e) => { e.preventDefault(); onClose() }} onClick={(e) => e.target === dialog.current && onClose(false)}>
      <div className="sr-sheet-inner">
        <header className="sr-sheet-head">
          {book !== null ? (
            <button type="button" className="sr-icon" aria-label="Back to books" onClick={() => setBook(null)}><ChevronLeft size={20} /></button>
          ) : <span className="sr-icon" aria-hidden="true" />}
          <h2>{book !== null ? books[book][0] : 'Books'}</h2>
          <button type="button" className="sr-icon" aria-label="Close" onClick={() => onClose()}><X size={19} /></button>
        </header>
        {book === null ? (
          <>
            <label className="sr-sheet-search"><Search size={16} aria-hidden="true" /><input type="search" placeholder="Find a book" aria-label="Find a book" value={q} onChange={(e) => setQ(e.target.value)} /></label>
            {!q.trim() && (
              <div className="sr-seg" role="tablist" aria-label="Testament">
                <button type="button" role="tab" aria-selected={testament === 'ot'} onClick={() => setTestament('ot')}>Old Testament</button>
                <button type="button" role="tab" aria-selected={testament === 'nt'} onClick={() => setTestament('nt')}>New Testament</button>
              </div>
            )}
            <div className="sr-sheet-books">
              {list.map((b) => (
                <button key={b.index} type="button" className="sr-sheet-book" aria-current={b.index === current ? 'true' : undefined}
                  onClick={() => (books[b.index][1] === 1 ? onPick(refFor(b.index, 1)) : setBook(b.index))}>
                  <span>{b.name}</span><span className="sr-muted">{books[b.index][1]}</span>
                </button>
              ))}
              {!list.length && <p className="sr-muted sr-pad">No book matches “{q}”.</p>}
            </div>
          </>
        ) : (
          <div className="sr-chapter-grid">
            {Array.from({ length: books[book][1] }, (_, i) => i + 1).map((c) => (
              <button key={c} type="button" aria-current={book === current && c === chapter ? 'true' : undefined} onClick={() => onPick(refFor(book, c))}
                aria-label={`${books[book][0]} chapter ${c}`}>{c}</button>
            ))}
          </div>
        )}
      </div>
    </dialog>
  )
}
