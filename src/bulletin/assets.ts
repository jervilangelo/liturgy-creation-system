import logo from './assets/eccm-logo.png?url'
import instapay from './assets/instapay-qr.png?url'
import newcomer from './assets/newcomer-qr.png?url'

/**
 * Template images taken from the reference bulletin: the logo exactly as embedded, the Chinabank
 * InstaPay QR cropped losslessly from the original card, and the newcomer form QR rebuilt module
 * for module from the original vector (verified to decode to the same address).
 */
export const IMAGES: Record<string, string> = { logo, instapay, newcomer }

/** Contact icons (24-unit outlines, stroked): Lucide shapes, as paths so the PDF can draw them. */
export const ICONS: Record<string, string[]> = {
  'icon:phone': [
    'M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384',
  ],
  'icon:mail': ['m22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7', 'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z'],
  'icon:podcast': [
    'M12 17v4',
    'M18 11a6 6 0 0 0-3-5.197',
    'M2 11a10 10 0 0 1 5-8.662',
    'M22 11a10 10 0 0 0-5-8.662',
    'M6 11a6 6 0 0 1 3-5.197',
    'M9 21h6',
    'M12 9a2 2 0 0 1 2 2v4a2 2 0 0 1-4 0v-4a2 2 0 0 1 2-2z',
  ],
  'icon:facebook': ['M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z'],
  'icon:pin': [
    'M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0',
    'M9 10a3 3 0 1 0 6 0a3 3 0 1 0-6 0',
  ],
  'icon:globe': ['M2 12a10 10 0 1 0 20 0a10 10 0 1 0-20 0', 'M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20', 'M2 12h20'],
}

export const isIcon = (src: string) => src.startsWith('icon:')
/** A template asset key, or the data URL of an image someone added. */
export const imageUrl = (src: string) => IMAGES[src] ?? src
