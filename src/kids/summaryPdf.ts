import fontkit from '@pdf-lib/fontkit'
import { PDFDocument, rgb } from 'pdf-lib'
import { pesos } from '../../shared/kids'
import arimoUrl from '../bulletin/fonts/Arimo.ttf?url'

/** A one-page A4 budget summary. Arimo is embedded so the peso sign prints. Loaded on demand. */
export async function summaryPdf({ month, lines, expenses, categoryLabel }: {
  month: string
  lines: string[]
  expenses: { expense_date: string; description: string; category: string; amount_centavos: number }[]
  categoryLabel: (k: string) => string
}): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  doc.registerFontkit(fontkit)
  const font = await doc.embedFont(await (await fetch(arimoUrl)).arrayBuffer(), { subset: true })
  doc.setTitle(`ECC Manila Kids Ministry — ${month} Budget Summary`)
  let page = doc.addPage([595.28, 841.89])
  const ink = rgb(0.13, 0.12, 0.1)
  const muted = rgb(0.42, 0.39, 0.35)
  const gold = rgb(0.72, 0.54, 0.17)
  let y = 780
  const text = (t: string, x: number, size: number, color = ink) => page.drawText(t, { x, y, size, font, color })
  text('ECC Manila — Kids Ministry', 56, 11, gold)
  y -= 26
  text(`${month} Budget Summary`, 56, 20)
  y -= 14
  page.drawLine({ start: { x: 56, y }, end: { x: 539, y }, thickness: 0.8, color: gold })
  y -= 26
  for (const l of lines) {
    if (l) text(l, 56, 11)
    y -= l ? 17 : 9
  }
  y -= 14
  text('Expenses', 56, 13)
  y -= 20
  const row = (cells: string[], color = ink) => {
    const xs = [56, 130, 360, 539]
    cells.forEach((c, i) => {
      const w = font.widthOfTextAtSize(c, 10)
      page.drawText(c, { x: i === 3 ? xs[3] - w : xs[i], y, size: 10, font, color })
    })
    y -= 16
    if (y < 60) {
      page = doc.addPage([595.28, 841.89])
      y = 790
    }
  }
  row(['Date', 'Purpose', 'Category', 'Amount'], muted)
  for (const e of expenses) {
    const purpose = e.description.length > 44 ? e.description.slice(0, 43) + '…' : e.description
    row([e.expense_date, purpose, categoryLabel(e.category), pesos(e.amount_centavos)])
  }
  if (!expenses.length) row(['', 'No expenses recorded.', '', ''], muted)
  row(['', '', 'Total', pesos(expenses.reduce((a, e) => a + e.amount_centavos, 0))])
  return doc.save()
}
