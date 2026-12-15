const logoSrc = `${import.meta.env.BASE_URL}img/logo.png`

export function Header() {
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
      </div>
    </header>
  )
}
