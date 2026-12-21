/** Budget Tracker: categories and the month's totals, all in whole centavos. */
export const CATEGORIES = [
  { key: 'food', label: 'Food' },
  { key: 'drinks', label: 'Drinks' },
  { key: 'activity', label: 'Activity Materials' },
  { key: 'printing', label: 'Printing' },
  { key: 'teaching', label: 'Teaching Materials' },
  { key: 'transportation', label: 'Transportation' },
  { key: 'other', label: 'Other' },
] as const
export const categoryLabel = (k: string) => CATEGORIES.find((c) => c.key === k)?.label ?? k

export interface Expense {
  id: string
  expense_date: string
  description: string
  category: string
  amount_centavos: number
  notes: string | null
  class_date: string | null
  reference: string | null
}
export interface Budget {
  requested_centavos: number | null
  approved_centavos: number | null
  received_centavos: number | null
  notes: string | null
}
export const EMPTY: Budget = { requested_centavos: null, approved_centavos: null, received_centavos: null, notes: null }
export const asInput = (c: number | null) => (c === null ? '' : (c / 100).toFixed(2))
export const lastDay = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10)

/** The month's numbers, all in whole centavos. Remaining uses received funds only. */
export function summarize(expenses: Expense[], budget: Budget) {
  const total = expenses.reduce((a, e) => a + e.amount_centavos, 0)
  const by = (keys: string[]) => expenses.filter((e) => keys.includes(e.category)).reduce((a, e) => a + e.amount_centavos, 0)
  const foodDrinks = by(['food', 'drinks'])
  const activity = by(['activity'])
  return {
    total,
    foodDrinks,
    activity,
    other: total - foodDrinks - activity,
    remaining: budget.received_centavos === null ? null : budget.received_centavos - total,
    planned: budget.approved_centavos ?? budget.requested_centavos,
    plannedBalance: (budget.approved_centavos ?? budget.requested_centavos) === null ? null : (budget.approved_centavos ?? budget.requested_centavos)! - total,
  }
}

