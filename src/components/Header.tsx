export function Header() {
  return (
    <header className="border-b border-line bg-ground">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4 sm:px-6">
        <svg aria-hidden="true" viewBox="0 0 20 20" className="size-5 text-accent">
          <rect x="8.5" y="2" width="3" height="16" rx="0.5" fill="currentColor" />
          <rect x="3.5" y="6" width="13" height="3" rx="0.5" fill="currentColor" />
        </svg>
        <div className="flex items-baseline gap-2.5">
          <h1 className="text-[17px] font-semibold tracking-tight">Liturgy</h1>
          <p className="text-sm text-muted">Sunday Worship Planning</p>
        </div>
      </div>
    </header>
  )
}
