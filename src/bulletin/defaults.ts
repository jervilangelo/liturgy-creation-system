/**
 * Recurring bulletin content, as printed on the Ordinary Sunday reference. These are editable
 * defaults: a bulletin copies them, and "Save as default" (with confirmation) updates them for
 * future bulletins without touching saved ones. Giving details and QR codes are copied exactly.
 */
export interface RecurringContent {
  quote: { text: string; reference: string }
  announcements: { what: string; when: string }[]
  sermonSchedule: { date: string; passage: string }[]
  giving: { bank: string; account: string; note: string }
  newcomer: { heading: string; body: string; email: string }
  contacts: { phone: string; email: string; sermons: string; facebook: string; address: string; website: string }
  mission: string
}

export const DEFAULT_RECURRING: RecurringContent = {
  quote: {
    text: 'And they offered great sacrifices that day and rejoiced, for God had made them rejoice with great joy; the women and children also rejoiced. And the joy of Jerusalem was heard far away.',
    reference: 'Nehemiah 12:43',
  },
  announcements: [{ what: 'Foundations Class: Church History', when: 'Every Sunday, 9:30 AM' }],
  sermonSchedule: [],
  giving: {
    bank: 'China Bank:',
    account: 'Account Number: 1211 0001 3764 (Checking)',
    note: 'You may also scan the QR code on the right.',
  },
  newcomer: {
    heading: 'New Comer Information Form',
    body: 'If you’re new here, please scan this QR to fill the New Comer Information Form. Join us at our welcome reception immediately after this service to meet our friendly welcome team. We would love to get to know you and help you get better connected at ECCM. You can also contact',
    email: 'eccmanilaph@gmail.com',
  },
  contacts: {
    phone: '+63 906 567 9481',
    email: 'eccmanilaph@gmail.com',
    sermons: 'Evangelical Covenant Church Manila Sermons',
    facebook: 'facebook.com/eccm.ph',
    address: '3rd Level, University Mall Vito Cruz, Manila',
    website: 'https://ecc-manila.org/',
  },
  mission:
    'ECCM is an embassy of the Lord Jesus Christ in Manila, making disciples from the regions to become Gospel ambassadors to the nations. By His grace and for His glory.',
}

export const DOXOLOGY =
  'Praise God from whom all blessings flow\nPraise Him, all creatures here below\nPraise Him above, ye heavenly hosts\nPraise Father, Son, and Holy Ghost. Amen.'
