import { Check, ExternalLink, Link2, Search, SearchX, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { KIND_LABEL, matchesResource, RESOURCE_CATEGORIES, type ResourceEntry } from '../../shared/resources'
import { secondaryButton } from '../components/ActionButtons'
import { Header } from '../components/Header'
import { ModuleLoading } from '../components/ModuleLoading'
import { MODULE_COPY, useModuleEntry } from '../components/moduleEntry'
import { loadResources } from '../resources/api'
import { PlatformIcon } from '../resources/PlatformIcon'
import '../resources/resources.css'

/** Resources: a read-only directory of the ministry's shared documents, rooms and sites. */
export default function ResourcesPage({ onSignOut }: { onSignOut: () => void }) {
  const [resources, setResources] = useState<ResourceEntry[] | null>(null)
  const [error, setError] = useState<string>()
  const [attempt, setAttempt] = useState(0)
  const [query, setQuery] = useState('')
  const [copied, setCopied] = useState<string | null>(null)
  const [announce, setAnnounce] = useState('')
  const timer = useRef<number | undefined>(undefined)
  const search = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let live = true
    loadResources(attempt > 0).then(
      (list) => live && setResources(list),
      (e: Error) => live && setError(e.message),
    )
    return () => {
      live = false
    }
  }, [attempt])
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const entry = useModuleEntry(error && !resources ? 'failed' : resources ? 'ready' : 'loading')
  const all = resources ?? []
  const shown = all.filter((r) => matchesResource(r, query))
  const groups = RESOURCE_CATEGORIES.map((category) => ({ category, items: shown.filter((r) => r.category === category) })).filter((g) => g.items.length)

  const copy = async (r: ResourceEntry) => {
    try {
      await navigator.clipboard.writeText(r.url)
      setCopied(r.id)
      setAnnounce(`Link to ${r.title} copied.`)
    } catch {
      setAnnounce('Could not copy the link. Open the resource and copy it from the address bar.')
    }
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setCopied(null), 1600)
  }
  const clear = () => {
    setQuery('')
    search.current?.focus()
  }

  return (
    <div className="workspace resources-page min-h-dvh" data-module={entry.attr}>
      <Header module="resources" onSignOut={onSignOut} />
      <ModuleLoading
        state={entry.state}
        title={MODULE_COPY.resources.title}
        detail={MODULE_COPY.resources.detail}
        error={error}
        onRetry={() => {
          setError(undefined)
          setAttempt((n) => n + 1)
        }}
      />
      <main className="mx-auto w-full max-w-6xl px-4 py-5 sm:px-6 sm:py-6">
        <header className="res-head">
          <div>
            <h2>Resources</h2>
            <p>Access essential ministry documents, meeting rooms, and shared resources.</p>
          </div>
          <div className="res-search" role="search">
            <Search aria-hidden="true" size={16} strokeWidth={1.75} />
            <input
              ref={search}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Escape' && query && (e.preventDefault(), setQuery(''))}
              placeholder="Search resources"
              aria-label="Search resources by name, description, category, or type"
              autoComplete="off"
              spellCheck={false}
              enterKeyHint="search"
            />
            {query && (
              <button type="button" onClick={clear} aria-label="Clear search">
                <X aria-hidden="true" size={14} strokeWidth={2} />
              </button>
            )}
          </div>
        </header>
        <p className="res-count" aria-live="polite">
          {resources && (query ? `${shown.length} of ${all.length} resources` : `${all.length} resources`)}
        </p>

        {resources && (groups.length ? (
          <div className="res-groups">
            {groups.map(({ category, items }) => {
              const id = 'res-' + category.toLowerCase().replace(/[^a-z]+/g, '-')
              return (
                <section key={category} aria-labelledby={id} className="res-group">
                  <h3 id={id}>{category}</h3>
                  <ul className="res-list">
                    {items.map((r) => (
                      <li key={r.id} className="res-item">
                        <a className="res-link" href={r.url} target="_blank" rel="noopener noreferrer">
                          <span className="res-icon"><PlatformIcon kind={r.kind} /></span>
                          <span className="res-title">{r.title}</span>
                          {r.description && <span className="res-desc">{r.description}</span>}
                          <span className="res-kind">{KIND_LABEL[r.kind]}</span>
                          <ExternalLink aria-hidden="true" className="res-ext" size={15} strokeWidth={1.75} />
                          <span className="sr-only"> (opens in a new tab)</span>
                        </a>
                        <button
                          type="button"
                          className="res-copy"
                          onClick={() => void copy(r)}
                          aria-label={`Copy link to ${r.title}`}
                          title="Copy link"
                        >
                          {copied === r.id ? <Check aria-hidden="true" size={16} strokeWidth={2} /> : <Link2 aria-hidden="true" size={16} strokeWidth={1.75} />}
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )
            })}
          </div>
        ) : (
          <div className="res-empty">
            <SearchX aria-hidden="true" size={22} strokeWidth={1.75} />
            <h3>No matching resources</h3>
            <p>Nothing matches “{query.trim()}”. Try a name, a category, or a type such as Sheets or Drive.</p>
            <button type="button" className={secondaryButton} onClick={clear}>Clear Search</button>
          </div>
        ))}

        {resources && <p className="res-note">Resources open in a new tab. Some need a Google or Canva account that has been given access.</p>}
        <p className="sr-only" role="status">{announce}</p>
      </main>
    </div>
  )
}
