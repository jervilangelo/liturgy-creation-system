import { LogOut } from 'lucide-react'

const logoSrc = `${import.meta.env.BASE_URL}img/logo.png`

export function Header({ onSignOut }: { onSignOut?: () => void }) {
  return (
    <header className="border-b border-line bg-ground">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-6">
        <img
          src={logoSrc}
          alt="Evangelical Covenant Church Manila"
          width={990}
          height={830}
          className="h-10 w-auto shrink-0"
        />
        <h1 className="text-[17px] font-semibold tracking-tight">Liturgy Planning</h1>
        {onSignOut && (
          <button
            type="button"
            onClick={onSignOut}
            className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-md px-2.5 text-sm text-muted transition-colors hover:bg-raised hover:text-ink"
          >
            <LogOut aria-hidden="true" className="size-4" strokeWidth={1.75} />
            Sign out
          </button>
        )}
      </div>
    </header>
  )
}
