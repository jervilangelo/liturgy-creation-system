/**
 * Profile picture processing, in the browser before upload: the file's real type is read from its
 * bytes (not its name), it is decoded and checked, then the chosen square is drawn to a 512×512
 * canvas. Re-encoding drops every bit of metadata (EXIF location, camera, comments).
 */
export const MAX_INPUT_BYTES = 12 * 1024 * 1024
export const OUTPUT = 512
const MIN_SIDE = 128

export type ImageKind = 'image/jpeg' | 'image/png' | 'image/webp'
export function sniff(bytes: Uint8Array): ImageKind | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  if (bytes.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => bytes[i] === b)) return 'image/png'
  if (bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP') return 'image/webp'
  return null
}

export async function readPicture(file: File): Promise<{ bitmap: ImageBitmap; kind: ImageKind }> {
  if (file.size > MAX_INPUT_BYTES) throw new Error('Choose a picture under 12 MB.')
  const kind = sniff(new Uint8Array(await file.slice(0, 16).arrayBuffer()))
  if (!kind) throw new Error('Choose a JPG, PNG or WebP picture.')
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw new Error('That picture couldn’t be opened. It may be damaged.')
  }
  if (bitmap.width < MIN_SIDE || bitmap.height < MIN_SIDE) {
    bitmap.close()
    throw new Error(`Choose a picture at least ${MIN_SIDE} × ${MIN_SIDE} pixels.`)
  }
  if (bitmap.width * bitmap.height > 60_000_000) {
    bitmap.close()
    throw new Error('That picture is too large to process. Use a smaller one.')
  }
  return { bitmap, kind }
}

/** The square to keep: zoom ≥ 1 (1 = the shorter side fits), offsets in output pixels. */
export interface Crop {
  zoom: number
  x: number
  y: number
}
/** Where the image sits inside a square viewport of `size` px for a crop. */
export function placement(w: number, h: number, size: number, c: Crop) {
  const scale = (size / Math.min(w, h)) * c.zoom
  const dw = w * scale
  const dh = h * scale
  const maxX = (dw - size) / 2
  const maxY = (dh - size) / 2
  const x = Math.max(-maxX, Math.min(maxX, c.x))
  const y = Math.max(-maxY, Math.min(maxY, c.y))
  return { left: (size - dw) / 2 + x, top: (size - dh) / 2 + y, width: dw, height: dh, x, y }
}

async function encode(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((r) => canvas.toBlob(r, type, quality))
}

/** The final picture: WebP where the browser can write it, else PNG (keeps transparency) or JPEG. */
export async function renderPicture(bitmap: ImageBitmap, kind: ImageKind, c: Crop): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = OUTPUT
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  const p = placement(bitmap.width, bitmap.height, OUTPUT, c)
  ctx.drawImage(bitmap, p.left, p.top, p.width, p.height)
  const webp = await encode(canvas, 'image/webp', 0.86)
  if (webp && webp.type === 'image/webp' && webp.size <= 1_000_000) return webp
  const fallback = await encode(canvas, kind === 'image/jpeg' ? 'image/jpeg' : 'image/png', 0.9)
  if (!fallback || fallback.size > 1_000_000) throw new Error('The processed picture is too large. Try a simpler image.')
  return fallback
}
