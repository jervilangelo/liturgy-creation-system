/** Reporting periods in Asia/Manila calendar days. */
export const PERIODS = [
  ['all', 'All Time'],
  ['year', 'Current Year'],
  ['prev-year', 'Previous Year'],
  ['month', 'Current Month'],
  ['3m', 'Last 3 Months'],
  ['6m', 'Last 6 Months'],
  ['12m', 'Last 12 Months'],
  ['custom', 'Custom Range'],
] as const
export type PeriodId = (typeof PERIODS)[number][0]

const pad = (n: number) => String(n).padStart(2, '0')
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate()
function monthsBack(today: string, n: number) {
  const [y, m, d] = today.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1 - n, 1))
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(Math.min(d, lastDay(t.getUTCFullYear(), t.getUTCMonth() + 1)))}`
}

export function periodRange(id: PeriodId, today: string, custom: { from: string; to: string }): { from: string | null; to: string | null } {
  const [y, m] = today.split('-').map(Number)
  switch (id) {
    case 'all': return { from: null, to: null }
    case 'year': return { from: `${y}-01-01`, to: `${y}-12-31` }
    case 'prev-year': return { from: `${y - 1}-01-01`, to: `${y - 1}-12-31` }
    case 'month': return { from: `${y}-${pad(m)}-01`, to: `${y}-${pad(m)}-${pad(lastDay(y, m))}` }
    case '3m': return { from: monthsBack(today, 3), to: today }
    case '6m': return { from: monthsBack(today, 6), to: today }
    case '12m': return { from: monthsBack(today, 12), to: today }
    case 'custom': return { from: custom.from || null, to: custom.to || null }
  }
}

const long = (iso: string) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
export function periodLabel(id: PeriodId, range: { from: string | null; to: string | null }, today: string): string {
  if (id === 'all') return 'All time'
  if (id === 'year' || id === 'prev-year') return range.from!.slice(0, 4)
  if (id === 'month') return new Date(today.slice(0, 7) + '-01T00:00:00Z').toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })
  if (!range.from && !range.to) return 'All time'
  return `${range.from ? long(range.from) : 'the beginning'} – ${range.to ? long(range.to) : 'the latest service'}`
}

export const periodSlug = (id: PeriodId, range: { from: string | null; to: string | null }) =>
  id === 'all' ? 'All-Time' : id === 'year' || id === 'prev-year' ? range.from!.slice(0, 4) : `${range.from ?? 'start'}_to_${range.to ?? 'latest'}`
