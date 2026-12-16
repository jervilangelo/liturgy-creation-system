import { ChevronDown, ChevronLeft, ChevronRight, Search, X } from 'lucide-react'
import { adjacent, books, chapterOf, expandReference, matchesBook } from '../../utils/bible'
import { useRef, useState, type ReactNode } from 'react'

const groups: [string, number, number][] = [
  ['Pentateuch', 0, 5],
  ['Historical Books', 5, 17],
  ['Poetry and Wisdom', 17, 22],
  ['Major Prophets', 22, 27],
  ['Minor Prophets', 27, 39],
  ['Gospels', 39, 43],
  ['Acts', 43, 44],
  ['Pauline Epistles', 44, 57],
  ['General Epistles', 57, 65],
  ['Revelation', 65, 66],
]

export function Navigation({
  reference,
  go,
  children,
}: {
  reference: string
  go: (ref: string) => void
  children?: ReactNode
}) {
  const current = chapterOf(reference)
  const dialog = useRef<HTMLDialogElement>(null)
  const [nt, setNt] = useState((current?.index ?? 0) >= 39)
  const [query, search] = useState('')
  const [book, select] = useState<number>()
  const prev = adjacent(reference, -1)
  const next = adjacent(reference, 1)
  return (
    <div className="passage-nav">
      <div className="flex min-w-0 flex-[1_1_16rem] items-center gap-1">
        <button
          aria-label="Previous chapter"
          title={prev}
          disabled={!prev}
          className="study-btn"
          onClick={() => prev && go(prev)}
        >
          <ChevronLeft size={17} />
        </button>
        <button
          className="study-btn min-w-0 flex-1 text-ink"
          title="Choose a book and chapter"
          aria-haspopup="dialog"
          onClick={() => {
            select(undefined)
            search('')
            setNt((current?.index ?? 0) >= 39)
            dialog.current?.showModal()
          }}
        >
          <span className="truncate">{reference}</span>
          <ChevronDown className="shrink-0" size={15} />
        </button>
        {children}
        <button
          aria-label="Next chapter"
          title={next}
          disabled={!next}
          className="study-btn"
          onClick={() => next && go(next)}
        >
          <ChevronRight size={17} />
        </button>
      </div>
      <form
        className="flex min-w-0 flex-[1_1_12rem] gap-1"
        onSubmit={(e) => {
          e.preventDefault()
          const value = expandReference(String(new FormData(e.currentTarget).get('reference')))
          if (value) go(value)
        }}
      >
        <input
          className="study-input min-w-0 flex-1"
          name="reference"
          aria-label="Scripture reference"
          placeholder="Go to John 3:16"
          required
          maxLength={120}
        />
        <button className="study-btn" aria-label="Look up reference">
          <Search size={17} />
        </button>
      </form>
      <dialog
        aria-label="Choose a passage"
        ref={dialog}
        className="book-picker m-auto mb-0 max-h-[92dvh] w-full max-w-xl rounded-t-xl bg-surface text-ink shadow-xl backdrop:bg-black/30 sm:mb-auto sm:rounded-xl"
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current.close()
        }}
      >
        <div className="flex max-h-[90dvh] flex-col p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="mb-2 flex items-center justify-between">
            {book === undefined ? (
              <h2 className="font-semibold">Choose a book</h2>
            ) : (
              <button className="study-btn" onClick={() => select(undefined)}>
                <ChevronLeft size={16} />
                {books[book][0]}
              </button>
            )}
            <button aria-label="Close picker" className="study-btn" onClick={() => dialog.current?.close()}>
              <X size={18} />
            </button>
          </div>
          {book === undefined ? (
            <>
              <input
                className="study-input shrink-0"
                type="search"
                placeholder="Find a book"
                aria-label="Find a book"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
              <div className="study-segments my-2 grid grid-cols-2">
                {['Old Testament', 'New Testament'].map((t, i) => (
                  <button
                    key={t}
                    className="study-btn"
                    aria-pressed={nt === !!i && !query}
                    onClick={() => {
                      search('')
                      setNt(!!i)
                    }}
                  >
                    {t}
                  </button>
                ))}
              </div>
              <div className="overflow-y-auto overscroll-contain" key={String(nt) + query}>
                {groups.map(([title, start, end]) => {
                  if (!query && nt !== start >= 39) return null
                  const indices = books
                    .slice(start, end)
                    .map((_, i) => i + start)
                    .filter((i) => matchesBook(i, query))
                  return indices.length ? (
                    <section key={title}>
                      <h3 className="my-2 text-xs font-medium text-muted">{title}</h3>
                      <div className="grid grid-cols-2 gap-1 sm:grid-cols-4">
                        {indices.map((i) => (
                          <button
                            className="study-btn"
                            key={i}
                            aria-pressed={current?.index === i}
                            onClick={() => select(i)}
                          >
                            {books[i][0]}
                          </button>
                        ))}
                      </div>
                    </section>
                  ) : null
                })}
                {!books.some((_, i) => matchesBook(i, query)) && <p role="status">No matching books.</p>}
              </div>
            </>
          ) : (
            <div className="chapters grid grid-cols-5 gap-1 overflow-y-auto overscroll-contain sm:grid-cols-9">
              {Array.from({ length: books[book][1] }, (_, i) => (
                <button
                  key={i}
                  autoFocus={i === (book === current?.index ? current.chapter - 1 : 0)}
                  className="study-btn"
                  aria-pressed={book === current?.index && current.chapter === i + 1}
                  onClick={() => {
                    dialog.current?.close()
                    go(books[book][0] + ' ' + (i + 1))
                  }}
                >
                  {i + 1}
                </button>
              ))}
            </div>
          )}
        </div>
      </dialog>
    </div>
  )
}
