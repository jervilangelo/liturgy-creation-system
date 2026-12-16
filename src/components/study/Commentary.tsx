import { useEffect, useRef, useState } from 'react'
import { Link2, Link2Off, X } from 'lucide-react'
import { commentary, sources, type Commentary, type Selection, type Source } from '../../services/commentary'
import { copyText } from '../../utils/clipboard'
import { Navigation } from './Navigation'

export type Panel = { source: Source; independent?: string; size: number }
function selected(panel: Panel, reference: string): Selection {
  return { source: panel.source, ref: panel.independent ?? reference }
}
export default function CommentaryPanel({
  panel,
  reference,
  change,
  close,
}: {
  panel: Panel
  reference: string
  change: (p: Panel) => void
  close: () => void
}) {
  const { source, ref } = selected(panel, reference)
  const linked = !panel.independent
  const s = sources[source]
  const [filter, search] = useState({ ref, value: '' })
  const query = filter.ref === ref ? filter.value : ''
  const [notice, setNotice] = useState('')
  const [retry, refresh] = useState(0)
  const [result, setResult] = useState<{ key: string; data?: Commentary }>()
  const key = source + ref + ':' + retry
  const data = result?.key === key ? result.data : undefined
  const area = useRef<HTMLDivElement>(null)
  const verse = Number(/:(\d+)/.exec(ref)?.[1])
  const target = data?.sections.filter((x) => x.verse && x.verse <= verse).at(-1)
  useEffect(() => {
    let live = true
    commentary({ source, ref }).then(
      (data) => {
        if (live) setResult({ key, data })
      },
      () => {
        if (live) setResult({ key })
      },
    )
    return () => {
      live = false
    }
  }, [key, ref, source])
  useEffect(() => {
    const el = area.current
    if (el) {
      const hit = el.querySelector<HTMLElement>(query ? 'mark' : '[data-target]')
      const scroller = el.closest<HTMLElement>('.panel-content')
      if (scroller && scroller.scrollHeight > scroller.clientHeight) {
        scroller.scrollTop = hit
          ? hit.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - 44
          : 0
      } else if (hit && !el.closest('[hidden]')) hit.scrollIntoView({ block: 'nearest' })
    }
  }, [target, data, query])
  const highlight = (text: string) => {
    if (!query) return text
    const i = text.toLowerCase().indexOf(query.toLowerCase())
    if (i < 0) return text
    return (
      <>
        {text.slice(0, i)}
        <mark>{text.slice(i, i + query.length)}</mark>
        {text.slice(i + query.length)}
      </>
    )
  }
  const matches = data?.sections.filter((x) =>
    (x.title + ' ' + x.text).toLowerCase().includes(query.toLowerCase()),
  )
  const copy = (text: string) =>
    void copyText(text).then(
      () => setNotice('Copied.'),
      () => setNotice('Select the text to copy it manually.'),
    )
  return (
    <section className="companion space-y-2">
      <div className="flex items-center gap-1">
        <select
          className="study-input flex-1"
          value={source}
          aria-label="Commentary author"
          onChange={(e) => {
            search({ ref, value: '' })
            change({ ...panel, source: e.target.value as Source })
          }}
        >
          {Object.entries(sources).map(([id, s]) => (
            <option key={id} value={id}>
              {s.author}
            </option>
          ))}
        </select>
        <button className="study-btn" aria-label="Close commentary" onClick={close}>
          <X size={17} />
        </button>
      </div>
      <div className="flex flex-wrap items-center justify-between">
        <button
          className="study-btn"
          title={linked ? 'Follow the Bible reader' : 'Browse independently. Click to follow the reader.'}
          aria-pressed={linked}
          onClick={() => change({ ...panel, independent: linked ? ref : undefined })}
        >
          {linked ? <Link2 size={16} /> : <Link2Off size={16} />}Link to Scripture
        </button>
        <label className="flex items-center gap-2">
          Aa
          <input
            aria-label="Commentary text size"
            className="w-20 accent-accent"
            type="range"
            min="14"
            max="26"
            value={panel.size}
            onChange={(e) => change({ ...panel, size: +e.target.value })}
          />
        </label>
      </div>
      {!linked && <Navigation key={ref} reference={ref} go={(independent) => change({ ...panel, independent })} />}
      <h2 className="font-semibold">
        {s.title} · {data?.ref ?? ref}
      </h2>
      <a href={s.url} target="_blank" rel="noreferrer" className="text-xs text-muted underline">
        {s.edition}
      </a>
      {result?.key !== key ? (
        <p className="study-loading" role="status">
          Opening commentary…
        </p>
      ) : !data ? (
        <p role="alert">
          Unable to load commentary.{' '}
          <button className="study-btn" onClick={() => refresh(retry + 1)}>
            Retry
          </button>
        </p>
      ) : !data.sections.length ? (
        <p>
          No {source === 'spurgeon' ? 'Spurgeon exposition' : 'Matthew Henry commentary'} is available for this
          passage.
          {source === 'spurgeon' && (
            <button className="study-btn" onClick={() => change({ ...panel, source: 'henry' })}>
              Try Matthew Henry
            </button>
          )}
        </p>
      ) : (
        <>
          <input
            className="study-input w-full"
            type="search"
            placeholder="Find in commentary"
            value={query}
            onChange={(e) => search({ ref, value: e.target.value })}
          />
          <button className="study-btn" onClick={() => copy(data.citation)}>
            Copy citation
          </button>
          <span role="status">{notice}</span>
          {!!verse && target?.verse !== verse && (
            <p className="text-xs text-muted">
              No exact verse heading. Showing {target ? 'the preceding section' : 'chapter commentary'}.
            </p>
          )}
          {!matches?.length && <p>No matching sections.</p>}
          <div ref={area} className="commentary-text relative">
            {matches?.map((x) => (
              <details key={key + x.title} open data-target={x === target ? '' : undefined}>
                <summary
                  className={
                    'cursor-pointer py-2 font-semibold ' + (x === target ? 'bg-accent-soft text-accent' : '')
                  }
                >
                  {highlight(x.title)}
                </summary>
                <div
                  className="whitespace-pre-wrap leading-relaxed wrap-anywhere"
                  style={{ fontFamily: 'Lora, Georgia, serif', fontSize: panel.size }}
                >
                  {highlight(x.text)}
                </div>
                <button className="study-btn" onClick={() => copy(x.text)}>
                  Copy section
                </button>
              </details>
            ))}
          </div>
        </>
      )}
    </section>
  )
}
