import { AlertTriangle, ChevronLeft, ChevronRight, Copy, Download, Pencil, Plus, Printer, Receipt, Search, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { foodLabel, parsePesos, pesos, sundayOccurrence } from '../../shared/kids'
import { primaryButton, secondaryButton } from '../components/ActionButtons'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { supabase } from '../lib/supabase'
import { copyText } from '../utils/clipboard'
import type { KidsData } from './api'
import { asInput, CATEGORIES, categoryLabel, EMPTY, lastDay, summarize, type Budget, type Expense } from './budget'
import { Dialog } from './Dialog'
import { foodOf, monthLabel, shortDate, stepMonth, type Extras } from './model'

type Notify = (message: string, error?: boolean) => void

export function BudgetTab({ data, extras, month, setMonth, notify }: { data: KidsData; extras: Extras; month: string; setMonth: (m: string) => void; notify: Notify }) {
  const [loaded, setLoaded] = useState<{ month: string; expenses: Expense[]; budget: Budget; error: string } | null>(null)
  const current = loaded?.month === month ? loaded : null
  const expenses = current?.expenses ?? null
  const budget = current?.budget ?? EMPTY
  const error = current?.error ?? ''
  const setBudget = (b: Budget) => setLoaded((l) => (l ? { ...l, budget: b } : l))
  const [category, setCategory] = useState('all')
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<Partial<Expense> | null>(null)
  const [deleting, setDeleting] = useState<Expense | null>(null)
  const seq = useRef(0)

  const load = useCallback(async () => {
    if (!supabase) return setLoaded({ month, expenses: [], budget: EMPTY, error: '' })
    const n = ++seq.current
    const [e, b] = await Promise.all([
      supabase.from('kids_ministry_expenses').select('id,expense_date,description,category,amount_centavos,notes,class_date,reference').gte('expense_date', month + '-01').lte('expense_date', lastDay(month)).order('expense_date').order('created_at'),
      supabase.from('kids_ministry_monthly_budgets').select('requested_centavos,approved_centavos,received_centavos,notes').eq('month', month + '-01').maybeSingle(),
    ])
    if (n !== seq.current) return
    if (e.error || b.error) {
      const missing = [e.error, b.error].some((x) => x && (x.code === '42P01' || x.code === 'PGRST205'))
      setLoaded({ month, expenses: [], budget: EMPTY, error: missing ? 'The budget tables are not in the database yet.' : 'Monthly expenses could not be loaded.' })
      return
    }
    setLoaded({ month, expenses: e.data as Expense[], budget: b.data ?? EMPTY, error: '' })
  }, [month])
  useEffect(() => {
    const t = window.setTimeout(() => void load(), 0)
    return () => window.clearTimeout(t)
  }, [load])

  // Estimated food: active classes this month, by their own Sunday's menu or override.
  const classes = data.schedule.rows.filter((r) => r.kind === 'lesson' && r.date?.startsWith(month))
  const estimate = classes.map((r) => ({ row: r, food: foodOf(r.date!, data.menu, extras) }))
  const estimated = estimate.reduce((a, x) => a + (x.food.food === null ? 0 : x.food.centavos), 0)
  const needed = estimate.filter((x) => x.food.food === null)
  const cancelled = data.schedule.rows.filter((r) => r.kind === 'special' && r.status === 'cancelled' && r.date?.startsWith(month))
  const s = summarize(expenses ?? [], budget)
  const shown = (expenses ?? []).filter((e) => (category === 'all' || e.category === category) && (!query.trim() || (e.description + ' ' + (e.notes ?? '') + ' ' + (e.reference ?? '')).toLowerCase().includes(query.trim().toLowerCase())))
  const byCategory = CATEGORIES.map((c) => ({ ...c, total: (expenses ?? []).filter((e) => e.category === c.key).reduce((a, e) => a + e.amount_centavos, 0) })).filter((c) => c.total > 0)
  const max = Math.max(1, ...byCategory.map((c) => c.total))

  const summaryText = () =>
    [
      'ECC Manila — Kids Ministry',
      `${monthLabel(month)} Budget Summary`,
      '',
      `Requested Budget: ${budget.requested_centavos === null ? 'Not entered' : pesos(budget.requested_centavos)}`,
      `Approved Budget: ${budget.approved_centavos === null ? 'Not entered' : pesos(budget.approved_centavos)}`,
      `Received Budget: ${budget.received_centavos === null ? 'Not entered' : pesos(budget.received_centavos)}`,
      '',
      `Food and Drinks: ${pesos(s.foodDrinks)}`,
      `Activity Materials: ${pesos(s.activity)}`,
      ...(s.other ? [`Other Expenses: ${pesos(s.other)}`] : []),
      `Total Expenses: ${pesos(s.total)}`,
      '',
      `Remaining Balance: ${s.remaining === null ? 'Not available (received funds not entered)' : pesos(s.remaining)}`,
    ].join('\n')

  async function downloadPdf() {
    try {
      const { summaryPdf } = await import('./summaryPdf')
      const bytes = await summaryPdf({ month: monthLabel(month), lines: summaryText().split('\n').slice(2), expenses: expenses ?? [], categoryLabel })
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }))
      const a = document.createElement('a')
      a.href = url
      a.download = `ECCM-Kids-Ministry-Budget-${month}.pdf`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 2000)
    } catch {
      notify('The PDF could not be made. Try again.', true)
    }
  }
  function print() {
    document.documentElement.dataset.printing = 'kids-budget'
    const done = () => {
      delete document.documentElement.dataset.printing
      window.removeEventListener('afterprint', done)
    }
    window.addEventListener('afterprint', done)
    window.print()
  }

  return (
    <div className="kids-budget">
      <div className="kids-toolbar">
        <div className="kids-month" role="group" aria-label="Budget month">
          <button type="button" className="kids-icon-btn" aria-label="Previous month" onClick={() => setMonth(stepMonth(month, -1))}><ChevronLeft size={18} aria-hidden="true" /></button>
          <label className="kids-month-input">
            <span>{monthLabel(month)}</span>
            <input type="month" value={month} aria-label="Choose month" onChange={(e) => /^\d{4}-\d{2}$/.test(e.target.value) && setMonth(e.target.value)} />
          </label>
          <button type="button" className="kids-icon-btn" aria-label="Next month" onClick={() => setMonth(stepMonth(month, 1))}><ChevronRight size={18} aria-hidden="true" /></button>
        </div>
        <div className="kids-toolbar-end">
          <button type="button" className={secondaryButton} onClick={() => void copyText(summaryText()).then(() => notify('Summary copied for Messenger.'), () => notify('Copy failed.', true))} disabled={!expenses}>
            <Copy size={16} aria-hidden="true" /><span className="kids-hide-sm">Copy Summary</span>
          </button>
          <button type="button" className={secondaryButton} onClick={() => void downloadPdf()} disabled={!expenses}>
            <Download size={16} aria-hidden="true" /><span className="kids-hide-sm">Download PDF</span>
          </button>
          <button type="button" className={secondaryButton} onClick={print} disabled={!expenses} aria-label="Print Summary">
            <Printer size={16} aria-hidden="true" /><span className="kids-hide-sm">Print</span>
          </button>
          <button type="button" className={primaryButton} onClick={() => setEditing({ expense_date: data.today.startsWith(month) ? data.today : month + '-01', category: 'food' })} disabled={!!error}>
            <Plus size={16} aria-hidden="true" /> Add Expense
          </button>
        </div>
      </div>
      {error && <p className="kids-banner is-error" role="alert"><AlertTriangle size={16} aria-hidden="true" /> {error} <button type="button" onClick={() => void load()}>Retry</button></p>}

      <div className="kids-stats" aria-live="polite">
        <Stat label="Estimated food budget" value={pesos(estimated)} note={`${classes.length} class${classes.length === 1 ? '' : 'es'}${cancelled.length ? ` · ${cancelled.length} cancelled excluded` : ''}`} tone="estimate" />
        <Stat label="Requested" value={budget.requested_centavos === null ? '—' : pesos(budget.requested_centavos)} note="Planned" />
        <Stat label="Approved" value={budget.approved_centavos === null ? '—' : pesos(budget.approved_centavos)} note="Planned" />
        <Stat label="Received" value={budget.received_centavos === null ? '—' : pesos(budget.received_centavos)} note="Actual funds" />
        <Stat label="Total expenses" value={expenses ? pesos(s.total) : '…'} note={`Food & drinks ${pesos(s.foodDrinks)} · Activity ${pesos(s.activity)} · Other ${pesos(s.other)}`} />
        <Stat
          label="Remaining available"
          value={s.remaining === null ? 'Unavailable' : pesos(s.remaining)}
          note={s.remaining === null ? 'Enter received funds' : s.remaining < 0 ? 'Expenses exceed received funds' : 'Received − expenses'}
          tone={s.remaining !== null && s.remaining < 0 ? 'over' : 'actual'}
        />
      </div>
      {s.plannedBalance !== null && <p className="kids-muted kids-small">Planned balance ({budget.approved_centavos !== null ? 'approved' : 'requested'} − expenses): {pesos(s.plannedBalance)}. Unused funds are not carried to the next month.</p>}
      {s.remaining !== null && s.remaining < 0 && <p className="kids-banner is-warn" role="alert"><AlertTriangle size={16} aria-hidden="true" /> Expenses are {pesos(-s.remaining)} over the funds received this month.</p>}

      <div className="kids-budget-grid">
        <BudgetForm key={month + JSON.stringify(budget)} month={month} budget={budget} onSaved={(b) => { setBudget(b); notify('Monthly budget saved.') }} disabled={!!error} />
        <section className="kids-card" aria-labelledby="kids-food-estimate">
          <div className="kids-card-head"><h3 id="kids-food-estimate">Food by Sunday</h3><span className="kids-muted kids-small">Estimates · not expenses</span></div>
          {!estimate.length ? (
            <p className="kids-muted">No classes scheduled this month.</p>
          ) : (
            <ul className="kids-food-list">
              {estimate.map(({ row, food }) => (
                <li key={row.id}>
                  <span><strong>{shortDate(row.date!)}</strong> <small>{ordinal(sundayOccurrence(row.date!))} Sunday · Lesson {row.lesson}</small></span>
                  <span className={food.food === null ? 'kids-needs' : ''}>{food.food === null ? 'Choose food' : food.source === 'none' ? 'None' : foodLabel(food.food, food.drinks)}</span>
                  <span className="kids-amount">{food.food === null ? '—' : pesos(food.centavos)}</span>
                  <button type="button" className="kids-action" disabled={food.food === null || food.source === 'none' || !!error} onClick={() => setEditing({ expense_date: row.date!, class_date: row.date!, category: 'food', description: `Food: ${foodLabel(food.food ?? '', food.drinks)}`, amount_centavos: food.centavos, notes: 'Estimated amount — confirm the actual amount.' })}>
                    <Receipt size={16} aria-hidden="true" /><span className="kids-action-label">Record expense</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {needed.length > 0 && <p className="kids-needs kids-small">{needed.length} Sunday{needed.length === 1 ? '' : 's'} has no menu in the Fund sheet (fifth Sunday). Choose food in the class editor.</p>}
          {byCategory.length > 0 && (
            <>
              <h4 className="kids-subhead">Expenses by category</h4>
              <ul className="kids-bars">
                {byCategory.map((c) => (
                  <li key={c.key}>
                    <span>{c.label}</span>
                    <span className="kids-bar"><span style={{ width: `${(c.total / max) * 100}%` }} /></span>
                    <span className="kids-amount">{pesos(c.total)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>

      <section className="kids-card" aria-labelledby="kids-expenses">
        <div className="kids-card-head">
          <h3 id="kids-expenses">Expenses · {monthLabel(month)}</h3>
          <div className="kids-filters is-tight">
            <label className="kids-search"><Search size={16} aria-hidden="true" /><input type="search" placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search expenses" /></label>
            <select className="kids-select" value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category">
              <option value="all">All categories</option>
              {CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
            </select>
          </div>
        </div>
        {expenses === null ? (
          <p className="kids-muted">Loading monthly expenses…</p>
        ) : !shown.length ? (
          <p className="kids-muted">{expenses.length ? 'No expenses match.' : 'No expenses recorded this month.'}</p>
        ) : (
          <table className="kids-expenses">
            <thead><tr><th scope="col">Date</th><th scope="col">Purpose</th><th scope="col">Category</th><th scope="col" className="is-num">Amount</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {shown.map((e) => (
                <tr key={e.id}>
                  <td>{shortDate(e.expense_date)}</td>
                  <td><span>{e.description}</span>{(e.notes || e.reference) && <small>{[e.reference, e.notes].filter(Boolean).join(' · ')}</small>}</td>
                  <td>{categoryLabel(e.category)}</td>
                  <td className="is-num">{pesos(e.amount_centavos)}</td>
                  <td className="is-actions">
                    <button type="button" className="kids-icon-btn" aria-label={`Edit ${e.description}`} onClick={() => setEditing(e)}><Pencil size={16} aria-hidden="true" /></button>
                    <button type="button" className="kids-icon-btn" aria-label={`Delete ${e.description}`} onClick={() => setDeleting(e)}><Trash2 size={16} aria-hidden="true" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr><th scope="row" colSpan={3}>{category === 'all' && !query ? 'Total' : 'Shown total'}</th><td className="is-num">{pesos(shown.reduce((a, e) => a + e.amount_centavos, 0))}</td><td /></tr></tfoot>
          </table>
        )}
      </section>

      <div className="kids-print" aria-hidden="true">
        <h1>ECC Manila — Kids Ministry</h1>
        <h2>{monthLabel(month)} Budget Summary</h2>
        <pre>{summaryText().split('\n').slice(3).join('\n')}</pre>
        <table>
          <thead><tr><th>Date</th><th>Purpose</th><th>Category</th><th>Amount</th></tr></thead>
          <tbody>{(expenses ?? []).map((e) => <tr key={e.id}><td>{e.expense_date}</td><td>{e.description}</td><td>{categoryLabel(e.category)}</td><td>{pesos(e.amount_centavos)}</td></tr>)}</tbody>
        </table>
      </div>

      {editing && <ExpenseDialog
        key={editing.id ?? 'new'}
        value={editing}
        classDates={classes.map((r) => r.date!)}
        onClose={() => setEditing(null)}
        onSaved={() => { setEditing(null); notify('Expense saved.'); void load() }}
      />}
      <ConfirmDialog
        open={!!deleting}
        title="Delete expense?"
        message={deleting ? `${deleting.description} · ${pesos(deleting.amount_centavos)} on ${shortDate(deleting.expense_date)}. This cannot be undone.` : ''}
        confirmLabel="Delete"
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          const e = deleting
          setDeleting(null)
          if (!e || !supabase) return
          const { error } = await supabase.from('kids_ministry_expenses').delete().eq('id', e.id)
          if (error) notify('The expense could not be deleted.', true)
          else {
            notify('Expense deleted.')
            void load()
          }
        }}
      />
    </div>
  )
}

const ordinal = (n: number) => ['', '1st', '2nd', '3rd', '4th', '5th'][n] ?? n + 'th'

function Stat({ label, value, note, tone }: { label: string; value: string; note?: string; tone?: 'estimate' | 'actual' | 'over' }) {
  return (
    <div className={'kids-stat' + (tone ? ' is-' + tone : '')}>
      <span>{label}</span>
      <strong>{value}</strong>
      {note && <small>{note}</small>}
    </div>
  )
}

function BudgetForm({ month, budget, onSaved, disabled }: { month: string; budget: Budget; onSaved: (b: Budget) => void; disabled: boolean }) {
  const [form, setForm] = useState({ requested: asInput(budget.requested_centavos), approved: asInput(budget.approved_centavos), received: asInput(budget.received_centavos), notes: budget.notes ?? '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const parse = (s: string) => (s.trim() === '' ? null : s.trim() === '0' ? 0 : parsePesos(s))
  async function save() {
    const values = { requested_centavos: parse(form.requested), approved_centavos: parse(form.approved), received_centavos: parse(form.received) }
    for (const [k, v] of Object.entries(values)) if (v === null && form[k.split('_')[0] as 'requested'].trim() !== '') return setError('Enter amounts like 1500 or 1,500.00.')
    if (!supabase) return
    setBusy(true)
    setError('')
    const row = { month: month + '-01', ...values, notes: form.notes.trim() || null, updated_at: new Date().toISOString() }
    const { error } = await supabase.from('kids_ministry_monthly_budgets').upsert(row)
    setBusy(false)
    if (error) setError('The budget could not be saved.')
    else onSaved({ ...values, notes: row.notes })
  }
  const field = (key: 'requested' | 'approved' | 'received', label: string, hint: string) => (
    <label className="kids-field">
      <span>{label}</span>
      <span className="kids-peso"><b aria-hidden="true">₱</b><input inputMode="decimal" value={form[key]} placeholder="0.00" onChange={(e) => setForm({ ...form, [key]: e.target.value })} /></span>
      <small>{hint}</small>
    </label>
  )
  return (
    <section className="kids-card" aria-labelledby="kids-monthly-budget">
      <div className="kids-card-head"><h3 id="kids-monthly-budget">Monthly budget</h3></div>
      <div className="kids-form">
        {field('requested', 'Requested budget', 'What the ministry asked for')}
        {field('approved', 'Approved budget', 'What was approved')}
        {field('received', 'Actual received funds', 'Cash actually received')}
        <label className="kids-field"><span>Notes</span><textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>
        {error && <p className="kids-needs kids-small" role="alert">{error}</p>}
        <button type="button" className={primaryButton} disabled={busy || disabled} onClick={() => void save()}>{busy ? 'Saving…' : 'Save Budget'}</button>
      </div>
    </section>
  )
}

function ExpenseDialog({ value, classDates, onClose, onSaved }: { value: Partial<Expense>; classDates: string[]; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState(() => ({
    date: value.expense_date ?? '',
    description: value.description ?? '',
    category: value.category ?? 'food',
    amount: value.amount_centavos ? (value.amount_centavos / 100).toFixed(2) : '',
    notes: value.notes ?? '',
    classDate: value.class_date ?? '',
    reference: value.reference ?? '',
  }))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  // A stable id per dialog: a second click or a retry cannot record the expense twice.
  const [key] = useState(() => value.id ?? crypto.randomUUID())
  const prefilled = !value.id && value.amount_centavos !== undefined
  async function save() {
    const amount = parsePesos(form.amount)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.date)) return setError('Choose the expense date.')
    if (!form.description.trim()) return setError('Describe the purpose.')
    if (!amount) return setError('Enter a positive amount, such as 250 or 250.00.')
    if (!supabase || busy) return
    setBusy(true)
    setError('')
    const row = {
      expense_date: form.date,
      description: form.description.trim().slice(0, 200),
      category: form.category,
      amount_centavos: amount,
      notes: form.notes.trim() || null,
      class_date: form.classDate || null,
      reference: form.reference.trim() || null,
      updated_at: new Date().toISOString(),
    }
    const { error } = value.id
      ? await supabase.from('kids_ministry_expenses').update(row).eq('id', value.id)
      : await supabase.from('kids_ministry_expenses').insert({ id: key, ...row })
    setBusy(false)
    if (error && error.code !== '23505') return setError('The expense could not be saved.')
    onSaved()
  }
  return (
    <Dialog
      open
      title={value.id ? 'Edit Expense' : prefilled ? 'Record Food Expense' : 'Add Expense'}
      subtitle={prefilled ? 'Prefilled from the estimate. Confirm the actual amount spent.' : undefined}
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <button type="button" className={secondaryButton} onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className={primaryButton} onClick={() => void save()} disabled={busy}>{busy ? 'Saving…' : 'Save Expense'}</button>
        </>
      }
    >
      <div className="kids-form">
        <div className="kids-field-row">
          <label className="kids-field"><span>Date</span><input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></label>
          <label className="kids-field"><span>Category</span>
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              {CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
            </select>
          </label>
        </div>
        <label className="kids-field"><span>Purpose</span><input value={form.description} maxLength={200} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
        <div className="kids-field-row">
          <label className="kids-field"><span>{prefilled ? 'Actual amount' : 'Amount'}</span>
            <span className="kids-peso"><b aria-hidden="true">₱</b><input inputMode="decimal" value={form.amount} placeholder="0.00" onChange={(e) => setForm({ ...form, amount: e.target.value })} aria-describedby={prefilled ? 'kids-estimate-note' : undefined} /></span>
            {prefilled && <small id="kids-estimate-note">Estimated {pesos(value!.amount_centavos!)}</small>}
          </label>
          <label className="kids-field"><span>Related class (optional)</span>
            <select value={form.classDate} onChange={(e) => setForm({ ...form, classDate: e.target.value })}>
              <option value="">None</option>
              {[...new Set([...classDates, ...(form.classDate ? [form.classDate] : [])])].map((d) => <option key={d} value={d}>{shortDate(d)}</option>)}
            </select>
          </label>
        </div>
        <label className="kids-field"><span>Receipt or reference (optional)</span><input value={form.reference} maxLength={200} onChange={(e) => setForm({ ...form, reference: e.target.value })} /></label>
        <label className="kids-field"><span>Notes (optional)</span><textarea rows={2} value={form.notes} maxLength={1000} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>
        {error && <p className="kids-needs kids-small" role="alert">{error}</p>}
      </div>
    </Dialog>
  )
}
