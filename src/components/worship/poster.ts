import { formatServiceDate } from '../../utils/dateUtils'
import { heading, lines, type Services } from '../../utils/worship'
function paint(canvas: HTMLCanvasElement, rows: Services, logo: HTMLImageElement) {
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#faf7f1'
  ctx.fillRect(0, 0, 2160, 2700)
  ctx.fillStyle = '#455e4d'
  ctx.textAlign = 'center'
  ctx.font = '600 92px -apple-system,system-ui,sans-serif'
  ctx.fillText(heading, 1080, 305, 1910)
  const dates = Object.keys(rows).sort()
  const height = 2010 / dates.length
  for (const [i, day] of dates.entries()) {
    const top = 415 + height * i
    ctx.font = '600 56px -apple-system,system-ui,sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(formatServiceDate(day), 1080, top)
    ctx.textAlign = 'left'
    // Fit each service independently, including long names without spaces.
    for (let size = 58; size >= 20; size -= 2) {
      ctx.font = '400 ' + size + 'px -apple-system,system-ui,sans-serif'
      const wrapped: string[][] = []
      for (const [key, label] of lines) {
        const parts = [label + ':']
        for (const word of rows[day][key].trim().split(/\s+/)) {
          if (ctx.measureText(parts.at(-1) + ' ' + word).width <= 1650) parts[parts.length - 1] += ' ' + word
          else {
            parts.push('')
            for (const ch of word) {
              if (ctx.measureText(parts.at(-1) + ch).width > 1650) parts.push('')
              parts[parts.length - 1] += ch
            }
          }
        }
        wrapped.push(parts)
      }
      const count = wrapped.flat().length
      const gap = Math.min(104, (height - 100) / count)
      if (gap < size * 1.25 && size > 20) continue
      let y = top + gap + 14
      for (const line of wrapped.flat()) {
        ctx.fillText(line, 255, y)
        y += gap
      }
      break
    }
  }
  ctx.drawImage(logo, 1810, 2442, 266, 223)
}

let logo: HTMLImageElement | undefined
export async function draw(canvas: HTMLCanvasElement, rows: Services) {
  if (!logo) {
    logo = new Image()
    logo.src = import.meta.env.BASE_URL + 'img/logo.png'
  }
  try {
    await logo.decode()
  } catch {
    logo = undefined
    throw Error('Logo unavailable')
  }
  paint(canvas, rows, logo)
}

export async function schedulePng(rows: Services) {
  const canvas = document.createElement('canvas')
  canvas.width = 2160
  canvas.height = 2700
  await draw(canvas, rows)
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(Error('PNG unavailable')))),
  )
}
