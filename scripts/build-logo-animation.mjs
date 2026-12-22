#!/usr/bin/env node
/*
 * Builds the web assets for the animated ECCM Workspace logo (src/components/AnimatedLogo.tsx)
 * from the finished animation in assets/logo-animation/ (kept locally, not committed).
 *
 *   node scripts/build-logo-animation.mjs
 *
 * Writes public/brand/animated/:
 *   horizontal.json, stacked.json   the animation's own timeline data, framed to the official
 *                                   lockup's bounds (the master SVG viewBox), images by file name
 *   emblem*.png                     the emblem layers and the official emblem, shared by both,
 *                                   resampled (never redrawn) to 560 px wide
 * and the static horizontal lockups for the sidebar, public/brand/horizontal-on-{light,dark}@{2x,3x}.png.
 * Needs ffmpeg on PATH.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1')
const source = join(root, 'assets/logo-animation')
const lockups = join(root, 'ECCM-Workspace-Brand/02-primary-lockups')
const out = join(root, 'public/brand/animated')
mkdirSync(out, { recursive: true })
const tmp = mkdtempSync(join(tmpdir(), 'logo-'))
const resize = (input, output, width) =>
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', input, '-vf', `scale=${width}:-1:flags=lanczos`, '-pix_fmt', 'rgba', '-compression_level', '9', output])

const FILES = { skyline: 'emblem-skyline.png', globe: 'emblem-globe.png', lettering: 'emblem-lettering.png', manila: 'emblem-manila.png', official: 'emblem.png' }
let images
for (const kind of ['horizontal', 'stacked']) {
  const html = readFileSync(join(source, `animation/eccm-workspace-${kind}-animation.html`), 'utf8')
  const data = JSON.parse(html.match(/const data = (\{[\s\S]*?\});\n/)[1])
  // Frame the animation exactly like the official lockup: its master SVG's viewBox, no margin.
  const svg = readFileSync(join(source, `source/eccm-workspace-${kind}_on-light.svg`), 'utf8')
  const [x, y, w, h] = svg.match(/viewBox="([^"]+)"/)[1].split(/\s+/).map(Number)
  if (x || y) throw new Error(`${kind}: expected a viewBox at the origin`)
  images ??= data.images
  for (const k of Object.keys(FILES)) if (data.images[k] !== images[k]) throw new Error(`${kind}: ${k} differs between variants`)
  const { images: _, ...rest } = data
  writeFileSync(join(out, `${kind}.json`), JSON.stringify({ ...rest, frame: [w, h], scale: 1, origin: [0, 0], images: FILES }))
  console.log(kind, 'frame', w, h, 'duration', data.duration)
}
for (const [k, file] of Object.entries(FILES)) {
  const raw = join(tmp, file)
  writeFileSync(raw, Buffer.from(images[k].split(',')[1], 'base64'))
  resize(raw, join(out, file), 560)
}
for (const tone of ['light', 'dark']) {
  for (const [scale, width] of [['2x', 352], ['3x', 528]]) {
    resize(join(lockups, `eccm-workspace-horizontal_on-${tone}@hires.png`), join(root, `public/brand/horizontal-on-${tone}@${scale}.png`), width)
  }
}
rmSync(tmp, { recursive: true, force: true })
console.log('done:', out)
