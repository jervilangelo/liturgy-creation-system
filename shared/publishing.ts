/** Bulletin publishing: the two public Google Drive files, shared by the browser and the server. */
export type Destination = 'website' | 'digital'
export type PublishSource = 'generated' | 'manual'

export const DESTINATIONS: Record<Destination, { label: string; mime: 'image/png' | 'application/pdf'; maxBytes: number; env: string }> = {
  website: { label: 'ECCM Website Bulletin', mime: 'image/png', maxBytes: 25 * 1024 * 1024, env: 'GOOGLE_DRIVE_WEBSITE_BULLETIN_FILE_ID' },
  digital: { label: 'Digital QR Bulletin', mime: 'application/pdf', maxBytes: 60 * 1024 * 1024, env: 'GOOGLE_DRIVE_DIGITAL_BULLETIN_FILE_ID' },
}
export const isDestination = (v: unknown): v is Destination => v === 'website' || v === 'digital'

/** The complete bulletin normally has twelve pages; any other count needs the user's confirmation. */
export const EXPECTED_PAGES = 12
/** Upload chunk: a multiple of 256 KiB that fits Vercel's 4.5 MB request limit. */
export const PUBLISH_CHUNK = 4 * 1024 * 1024

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
/** Checks the file's own signature, not its name or the browser's guess. */
export function hasSignature(mime: 'image/png' | 'application/pdf', head: Uint8Array): boolean {
  if (mime === 'image/png') return PNG.every((b, i) => head[i] === b)
  // %PDF- within the first kilobyte, as PDF readers accept.
  const text = new TextDecoder('latin1').decode(head.subarray(0, 1024))
  return text.includes('%PDF-')
}

export const isSha256 = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v)
export const driveViewUrl = (id: string) => `https://drive.google.com/file/d/${id}/view`
export const WEBSITE_URL = 'https://ecc-manila.org/'
