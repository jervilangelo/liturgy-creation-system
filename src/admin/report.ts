import { ADMIN_ROLES, formatDate, ROLE_NAME, toCsv, type AdminRole, type Stats } from '../../shared/assignmentHistory'
import type { HistoryData } from './data'

/** Assignment reports from the figures on screen: plain text, CSV (formula-safe) and a PDF. */
export interface ReportMeta {
  period: string
  slug: string
  source: HistoryData['source'] | null
  fetchedAt: string | null
  generated: Date
}

const pct = (n: number) => `${Math.round(n * 100)}%`
const d = (iso: string | null) => (iso ? formatDate(iso) : '—')

export function summaryText(stats: Stats, meta: Omit<ReportMeta, 'generated'>): string {
  const s = stats.summary
  const lines = [
    'ECC Manila · Service Assignment Summary',
    `Period: ${meta.period}`,
    `Scheduled services: ${s.services}${stats.cancelled.length ? ` (${stats.cancelled.length} cancelled, not counted)` : ''}`,
    `Scripture/Creed Reader assignments: ${s.reader} · unfilled: ${s.unfilledReader}`,
    `Service Leader assignments: ${s.leader} · unfilled: ${s.unfilledLeader}`,
    '',
  ]
  for (const role of ADMIN_ROLES) {
    lines.push(`${ROLE_NAME[role]}:`)
    for (const r of stats.byRole[role].filter((x) => x.count || x.eligible)) lines.push(`  ${r.name}: ${r.count}${r.upcoming ? ` (${r.upcoming} upcoming)` : ''}`)
    lines.push('')
  }
  lines.push(`Source: ${meta.source ? `${meta.source.title} › ${meta.source.worksheet}` : 'Service Planning spreadsheet'}${meta.fetchedAt ? `, read ${new Date(meta.fetchedAt).toLocaleString('en-PH', { timeZone: 'Asia/Manila' })}` : ''}`)
  return lines.join('\n')
}

export function roleCsv(stats: Stats, role: AdminRole): string {
  return toCsv([
    ['Volunteer', 'Assignments', 'Share of role', 'Last assigned', 'Upcoming', 'Currently eligible'],
    ...stats.byRole[role].map((r) => [r.name, r.count, pct(r.pct), r.last ?? '', r.upcoming, r.eligible ? 'Yes' : 'No']),
  ])
}

export function historyCsv(stats: Stats, nameOf: (raw: string | null) => string): string {
  const rows = [...stats.services, ...stats.cancelled].sort((a, b) => a.date.localeCompare(b.date))
  return toCsv([
    ['Service date', 'Column', 'Scripture/Creed Reader', 'Service Leader', 'Status'],
    ...rows.map((s) => [s.date, s.column, nameOf(s.cells.scripture_reader), nameOf(s.cells.service_leader), s.cancelled ? 'Cancelled' : 'Scheduled']),
  ])
}

export function download(name: string, content: Blob | string, type = 'text/csv;charset=utf-8') {
  const blob = typeof content === 'string' ? new Blob(['\ufeff' + content], { type }) : content
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

/** A simple, print-friendly A4 report. pdf-lib loads only when a PDF is asked for. */
export async function reportPdf(stats: Stats, meta: ReportMeta, includeHistory: boolean, nameOf: (raw: string | null) => string): Promise<Blob> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib')
  const pdf = await PDFDocument.create()
  pdf.setTitle(`ECC Manila Service Assignment Report — ${meta.period}`)
  pdf.setCreator('ECCM Workspace')
  const regular = await pdf.embedFont(StandardFonts.Helvetica)
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const logoBytes = await fetch(`${import.meta.env.BASE_URL}img/logo.png`).then((r) => r.arrayBuffer()).catch(() => null)
  const logo = logoBytes ? await pdf.embedPng(logoBytes) : null
  const ink = rgb(0.13, 0.12, 0.11), muted = rgb(0.4, 0.38, 0.35), gold = rgb(0.95, 0.73, 0.26), line = rgb(0.85, 0.83, 0.8)
  const W = 595.28, H = 841.89, M = 48
  let page = pdf.addPage([W, H])
  let y = H - M
  const safe = (s: string) => s.replace(/[^\x20-\x7e\u00a0-\u00ff\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026]/g, '?')
  const text = (s: string, x: number, size = 10, font = regular, color = ink) => page.drawText(safe(s), { x, y, size, font, color })
  const need = (h: number) => {
    if (y - h < M) {
      page = pdf.addPage([W, H])
      y = H - M
    }
  }
  const fit = (s: string, width: number, size: number) => {
    let out = safe(s)
    while (out.length > 1 && regular.widthOfTextAtSize(out, size) > width) out = out.slice(0, -2) + '…'
    return out
  }

  if (logo) page.drawImage(logo, { x: M, y: y - 44, width: 52, height: (52 * logo.height) / logo.width })
  y -= 12
  text('ECC Manila', M + 64, 10, bold, muted)
  y -= 18
  text('Service Assignment Report', M + 64, 18, bold)
  y -= 16
  text(meta.period, M + 64, 11, regular, muted)
  y -= 22
  page.drawRectangle({ x: M, y, width: W - 2 * M, height: 2, color: gold })
  y -= 22

  const s = stats.summary
  const facts: [string, string][] = [
    ['Scheduled services', `${s.services}${stats.cancelled.length ? ` (${stats.cancelled.length} cancelled, not counted)` : ''}`],
    ['Scripture/Creed Reader assignments', `${s.reader} (${s.unfilledReader} unfilled)`],
    ['Service Leader assignments', `${s.leader} (${s.unfilledLeader} unfilled)`],
    ['Volunteers assigned', String(s.assignedVolunteers)],
    ['Active volunteers (current eligibility)', String(s.activeVolunteers)],
  ]
  for (const [k, v] of facts) {
    text(k, M, 10, regular, muted)
    text(v, M + 230, 10, bold)
    y -= 15
  }
  y -= 10

  const table = (title: string, head: string[], cols: number[], rows: string[][]) => {
    need(40)
    text(title, M, 12, bold)
    y -= 18
    const row = (cells: string[], font = regular, color = ink) => {
      need(16)
      let x = M
      cells.forEach((c, i) => {
        page.drawText(fit(c, cols[i] - 6, 9), { x, y, size: 9, font, color })
        x += cols[i]
      })
      y -= 13
    }
    row(head, bold, muted)
    page.drawLine({ start: { x: M, y: y + 9 }, end: { x: W - M, y: y + 9 }, thickness: 0.5, color: line })
    for (const r of rows) row(r)
    y -= 12
  }
  for (const role of ADMIN_ROLES) {
    table(`${ROLE_NAME[role]} distribution`, ['Volunteer', 'Assignments', 'Share', 'Last assigned', 'Upcoming'], [200, 80, 60, 90, 60],
      stats.byRole[role].map((r) => [r.name + (r.volunteerId ? '' : ' (not linked)'), String(r.count), pct(r.pct), d(r.last), String(r.upcoming)]))
  }
  table('Volunteer participation', ['Volunteer', 'Reader', 'Leader', 'Total', 'Unique Sundays'], [200, 60, 60, 60, 100],
    stats.people.map((p) => [p.name, String(p.reader), String(p.leader), String(p.total), String(p.uniqueSundays)]))
  const unfilled = stats.services.filter((x) => !x.cells.scripture_reader || !x.cells.service_leader)
  if (unfilled.length) table('Unfilled assignments', ['Service date', 'Missing'], [140, 300], unfilled.map((x) => [d(x.date), [!x.cells.scripture_reader && 'Scripture/Creed Reader', !x.cells.service_leader && 'Service Leader'].filter(Boolean).join(', ')]))
  if (includeHistory) {
    table('Assignment history', ['Service date', 'Scripture/Creed Reader', 'Service Leader', 'Status'], [90, 160, 160, 80],
      [...stats.services, ...stats.cancelled].sort((a, b) => a.date.localeCompare(b.date)).map((x) => [d(x.date), nameOf(x.cells.scripture_reader), nameOf(x.cells.service_leader), x.cancelled ? 'Cancelled' : 'Scheduled']))
  }
  need(40)
  const foot = [
    `Generated ${meta.generated.toLocaleString('en-PH', { timeZone: 'Asia/Manila' })} (Asia/Manila).`,
    `Data source: ${meta.source ? `${meta.source.title}, ${meta.source.worksheet} worksheet` : 'Service Planning spreadsheet'}${meta.fetchedAt ? `, read ${new Date(meta.fetchedAt).toLocaleString('en-PH', { timeZone: 'Asia/Manila' })}` : ''}.`,
    'Counts describe scheduling distribution only. Scripture and Creed reading share one field in the source, so they are one role here.',
  ]
  for (const l of foot) {
    text(l, M, 8, regular, muted)
    y -= 11
  }
  return new Blob([(await pdf.save()) as BlobPart], { type: 'application/pdf' })
}
