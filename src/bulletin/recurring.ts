import { textOf, type BulletinDoc, type TextElement } from './model'
import type { RecurringContent } from './defaults'

/** Reads the recurring content back from a bulletin, to save as defaults for future bulletins. */
export function extractRecurring(doc: BulletinDoc, base: RecurringContent): RecurringContent {
  const all = doc.pages.flatMap((p) => p.elements).filter((e): e is TextElement => e.type === 'text')
  const named = (n: string) => all.filter((e) => e.name === n)
  const one = (n: string) => named(n)[0]
  const runs = (e?: TextElement) => e?.paragraphs.flatMap((p) => p.runs.map((r) => r.text.trim())) ?? []
  const whats = named('Announcement').map(textOf)
  const whens = named('Schedule').map(textOf)
  const [quoteText, quoteRef] = runs(one('Church Scripture quotation'))
  const [bank, account] = runs(one('Giving details'))
  const [body, email] = runs(one('New Comer Information'))
  const t = (n: string, fallback: string) => (one(n) ? textOf(one(n)) : fallback)
  return {
    quote: { text: quoteText ?? base.quote.text, reference: quoteRef ?? base.quote.reference },
    announcements: whats.map((what, i) => ({ what, when: whens[i] ?? '' })),
    sermonSchedule: base.sermonSchedule,
    giving: { bank: bank ?? base.giving.bank, account: account ?? base.giving.account, note: t('Giving note', base.giving.note) },
    newcomer: { heading: t('New Comer heading', base.newcomer.heading), body: body ?? base.newcomer.body, email: email ?? base.newcomer.email },
    contacts: {
      phone: t('Phone', base.contacts.phone),
      email: t('Email', base.contacts.email),
      sermons: t('Sermons', base.contacts.sermons),
      facebook: t('Facebook', base.contacts.facebook),
      address: t('Address', base.contacts.address),
      website: t('Website', base.contacts.website),
    },
    mission: t('Mission statement', base.mission),
  }
}
