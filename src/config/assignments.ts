import type { ListId } from '../types/liturgy'

/**
 * Predefined lists of values (LOV).
 * Edit names here only; the form, preview and copied text all read from this file.
 * Order is the order shown in each dropdown.
 */
/** Choosing this asks for the guest's full name and title, which is what every output shows. */
export const GUEST_PREACHER = 'Guest Preacher (Custom)'

export const LISTS: Record<ListId, readonly string[]> = {
  serviceLeader: [
    'Bro. Eder Gayondato',
    'Deacon John Paul Tolin',
    'Deacon Angelo Kabigting',
    'Pastor Roseman Natunay',
    'Pastor Mark Casas',
  ],
  scriptureReader: [
    'Bro. Jervil Angelo De Leon',
    'Bro. Joshua Valientes',
    'Bro. Abbey Chavez',
    'Bro. Elbert Lloveras',
  ],
  musicLead: [
    'Bro. Jherwin Gadaingan',
    'Bro. Joshua Valientes',
    'Bro. Eder Gayondato',
  ],
  pastoralPrayer: [
    'Pastor Roseman Natunay',
    'Pastor Mark Casas',
    'Pastor Kim Castardo',
  ],
  communionFencing: [
    'Pastor Roseman Natunay',
    'Pastor Mark Casas',
    'Pastor Kim Castardo',
  ],
  creed: ['Nicene Creed', 'Apostles Creed'],
  preacher: ['Pastor Kim Castardo', 'Pastor Mark Casas', 'Pastor Roseman Natunay', 'Guest Preacher (Custom)'],
  exhortation: [
    'Bro. Jherwin Gadaingan',
    'Bro. Joshua Valientes',
    'Bro. Abbey Valientes',
    'Deacon Angelo Kabigting',
    'Bro. Jervil Angelo De Leon',
    'Deacon JP Tolin',
  ],
}
