/*
 * ECCM Workspace logo reveal: the finished animation's own engine (assets/logo-animation/
 * animation/motion.js), as a module. Timing, curves and drawing are unchanged; the only change is
 * that internal SVG ids carry a per-instance prefix, so two instances never share masks.
 * Deterministic: every frame is a pure function of t (seconds).
 */
const NS = 'http://www.w3.org/2000/svg'

export interface RevealData {
  frame: [number, number]
  scale: number
  origin: [number, number]
  glide: [number, number]
  duration: number
  timing: { city: number; globe: number; name: number; script: number; scriptDur: number; glide: number; glideDur: number; divider: number; word: number }
  emblem: { x: number; y: number; w: number; h: number }
  lockup: { divider: null | { x: number; y: number; width: number; height: number; fill: string; opacity: number }; paths: string[] }
  word: { fill: string; lift: number; letters: { ch: string; d: string }[] }
  /** Image URLs, already resolved. */
  images: Record<'skyline' | 'globe' | 'lettering' | 'manila' | 'official', string>
}

export interface Reveal {
  /** Seconds until the logo is complete and at rest (the end of the motion). */
  settled: number
  seek: (t: number) => void
  showStatic: () => void
}

type Attrs = Record<string, string | number>
const el = (tag: string, attrs: Attrs = {}, parent?: Element) => {
  const n = document.createElementNS(NS, tag) as SVGGraphicsElement
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v))
  if (parent) parent.appendChild(n)
  return n
}
// CSS cubic-bezier(x1,y1,x2,y2), solved exactly
const bezier = (x1: number, y1: number, x2: number, y2: number) => (x: number) => {
  if (x <= 0) return 0
  if (x >= 1) return 1
  const f = (a: number, b: number, s: number) => 3 * a * s * (1 - s) ** 2 + 3 * b * s * s * (1 - s) + s ** 3
  let lo = 0, hi = 1
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (f(x1, x2, m) < x) lo = m; else hi = m }
  return f(y1, y2, (lo + hi) / 2)
}
const EASE = {
  rise: bezier(0.22, 0.8, 0.24, 1), // arrives, never overshoots
  draw: bezier(0.45, 0.05, 0.2, 1), // lines: soft start, long landing
  pen: bezier(0.4, 0.1, 0.45, 1), // handwriting: close to even speed
  glide: bezier(0.65, 0, 0.18, 1), // the emblem making room
  letter: bezier(0.2, 0.75, 0.25, 1),
  soft: bezier(0.35, 0, 0.35, 1),
}

// Emblem space: the official PNG's own pixels (933 x 693)
const EW = 933, EH = 693, CX = 324.7, CY = 325, DISC = [324.69, 327.94, 325.9]
const arc = (rx: number, ry: number, y0: number, side: number) => {
  const x0 = CX + side * rx * Math.sqrt(1 - ((y0 - CY) / ry) ** 2)
  return `M${x0} ${y0}A${rx} ${ry} 0 0 ${side < 0 ? 1 : 0} ${CX - side * 3} ${CY - ry}`
}
// [path, pen width, start, duration]: each line of the globe leaves the skyline and travels outward or up
const GLOBE: [string, number, number, number][] = [
  [arc(304.5, 304.5, 470, -1), 40, 0.0, 1.02], [arc(304.5, 304.5, 470, 1), 40, 0.0, 1.02],
  [arc(195, 304.5, 470, -1), 39, 0.06, 0.96], [arc(195, 304.5, 470, 1), 39, 0.06, 0.96],
  ['M326.5 330V0', 40, 0.1, 0.84],
  ['M326 324.5H0', 40, 0.12, 0.76], ['M326 324.5H650', 40, 0.12, 0.76],
  ['M326 161.5H60', 38, 0.42, 0.64], ['M326 161.5H590', 38, 0.42, 0.64],
]
const SCRIPT: [number, number][][] = [ // "manila", in the order a hand writes it
  [[264, 646], [284, 632], [300, 622], [306, 625], [298, 640], [276, 662], [255, 680], [252, 685], [264, 676], [284, 662], [306, 649], [326, 643], [336, 648], [339, 662], [346, 668], [358, 663], [374, 652], [392, 649], [412, 654], [436, 659], [456, 656], [476, 646], [498, 630], [518, 623], [530, 627], [533, 636]],
  [[482, 643], [468, 662], [463, 680], [472, 687], [490, 676], [512, 655], [531, 638], [527, 650], [515, 670], [513, 684], [522, 687], [542, 672], [570, 645], [594, 627], [609, 624], [605, 636], [586, 656], [567, 676], [563, 687], [580, 678], [610, 656], [638, 634], [658, 626], [665, 634], [656, 654], [637, 674], [632, 686], [644, 685], [664, 668], [686, 649], [712, 631], [703, 645], [688, 664], [682, 680], [690, 688], [706, 681], [732, 660], [764, 630], [790, 608], [822, 574], [856, 543], [884, 527], [891, 530], [880, 546], [846, 575], [812, 598], [790, 616], [772, 646], [762, 670], [766, 686], [782, 684], [806, 668], [830, 646], [854, 629], [874, 623], [883, 628], [885, 637]],
  [[840, 640], [822, 660], [816, 680], [824, 688], [842, 677], [864, 655], [884, 638], [880, 650], [868, 669], [865, 683], [875, 687], [892, 676], [912, 657], [931, 640]],
]
const DOT: [number, number][] = [[733, 605], [746, 594]]
const LINES = [[405, 475], [475, 543.5], [543.5, 616]]
const smooth = (p: [number, number][]) => { // Catmull-Rom to cubic Béziers
  let d = `M${p[0]}`
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i - 1] || p[i], b = p[i], c = p[i + 1], e = p[i + 2] || c
    d += `C${b[0] + (c[0] - a[0]) / 6} ${b[1] + (c[1] - a[1]) / 6} ${c[0] - (e[0] - b[0]) / 6} ${c[1] - (e[1] - b[1]) / 6} ${c[0]} ${c[1]}`
  }
  return d
}

let instances = 0

/** Builds the reveal inside `svg` and shows its first frame. */
export function mountReveal(svg: SVGSVGElement, data: RevealData): Reveal {
  const { frame: [FW, FH], scale, origin, emblem, word, images, timing: T } = data
  const lockup = data.lockup
  const prefix = `reveal-${++instances}`
  const id = (name: string) => `${prefix}-${name}`
  const ids = { disc: id('disc'), globe: id('globe-lines'), name: id('name-lines'), script: id('script-pen'), soft: id('soft') }
  svg.setAttribute('viewBox', `0 0 ${FW} ${FH}`) // the same frame AnimatedLogo renders (the lockup's master viewBox)
  svg.textContent = ''
  const defs = el('defs', {}, svg)
  const stage = el('g', { transform: `translate(${origin[0]} ${origin[1]}) scale(${scale})` }, svg)
  const live = el('g', {}, stage)
  const mark = el('g', {}, live)
  const art = el('g', { transform: `translate(${emblem.x} ${emblem.y}) scale(${emblem.w / EW} ${emblem.h / EH})` }, mark)
  const image = (href: string, parent: Element, extra: Attrs = {}) => el('image', { href, x: 0, y: 0, width: EW, height: EH, preserveAspectRatio: 'none', ...extra }, parent)
  const mask = (maskId: string) => el('mask', { id: maskId, maskUnits: 'userSpaceOnUse', x: -20, y: -20, width: EW + 40, height: EH + 40 }, defs)
  const tracks: ((t: number) => void)[] = []
  const track = (start: number, dur: number, ease: (x: number) => number, draw: (k: number) => void) =>
    tracks.push((t) => draw(ease(Math.min(1, Math.max(0, (t - start) / dur)))))
  const pen = (d: string, w: number, parent: Element, cap: string) => {
    const s = el('path', { d, fill: 'none', stroke: '#fff', 'stroke-width': w, 'stroke-linecap': cap, 'stroke-linejoin': 'round' }, parent) as SVGPathElement
    const len = s.getTotalLength()
    s.setAttribute('stroke-dasharray', `${len + 1} ${len + 60}`)
    return (k: number) => { s.setAttribute('visibility', k > 0 ? 'visible' : 'hidden'); s.setAttribute('stroke-dashoffset', String((len + 1) * (1 - k))) }
  }
  // once a part is drawn, its mask opens fully: a pen misses corners by a fraction of a pixel
  const full = (m: Element, at: number) => {
    const r = el('rect', { x: -20, y: -20, width: EW + 40, height: EH + 40, fill: '#fff' }, m)
    track(at, 0.25, EASE.soft, (k) => r.setAttribute('opacity', String(k)))
  }

  // 1 · the city rises inside the globe's own circle
  const disc = el('clipPath', { id: ids.disc, clipPathUnits: 'userSpaceOnUse' }, defs)
  const rim = el('circle', { cx: DISC[0], cy: DISC[1], r: DISC[2] }, disc)
  const behind = el('g', {}, art)
  const city = image(images.skyline, el('g', { 'clip-path': `url(#${ids.disc})` }, art))
  track(T.city, 0.9, EASE.rise, (k) => {
    city.setAttribute('y', String(432 * (1 - k)))
    city.setAttribute('visibility', k > 0 ? 'visible' : 'hidden')
    rim.setAttribute('r', String(DISC[2] + 4 * Math.max(0, (k - 0.99) / 0.01)))
  })
  track(T.city, 0.35, EASE.soft, (k) => city.setAttribute('opacity', String(k)))

  // 2 · the globe draws up from the horizon
  const gm = mask(ids.globe)
  for (const [d, w, at, dur] of GLOBE) track(T.globe + at, dur, EASE.draw, pen(d, w, gm, 'butt'))
  full(gm, T.globe + 1.0)
  image(images.globe, behind, { mask: `url(#${ids.globe})` })

  // 3 · the church's name, line by line, behind a soft edge
  const lm = mask(ids.name), SOFT = 150
  const grad = el('linearGradient', { id: ids.soft, gradientUnits: 'objectBoundingBox' }, defs)
  const RW = 660 + SOFT
  el('stop', { offset: 660 / RW, 'stop-color': '#fff' }, grad)
  el('stop', { offset: 1, 'stop-color': '#fff', 'stop-opacity': 0 }, grad)
  LINES.forEach(([y0, y1], i) => {
    const r = el('rect', { y: y0, width: RW, height: y1 - y0, fill: `url(#${ids.soft})` }, lm)
    track(T.name + i * 0.1, 0.72, EASE.soft, (k) => r.setAttribute('x', String(260 - RW + k * RW)))
  })
  full(lm, T.name + 0.85)
  image(images.lettering, art, { mask: `url(#${ids.name})` })

  // 4 · "manila" is written by hand
  const sm = mask(ids.script)
  const strokes = SCRIPT.map((p) => {
    const d = smooth(p)
    const set = pen(d, 21, sm, 'round')
    const len = (el('path', { d }) as SVGPathElement).getTotalLength()
    return { set, len }
  })
  const total = strokes.reduce((n, s) => n + s.len, 0)
  track(T.script, T.scriptDur, EASE.pen, (k) => {
    let left = k * total
    for (const s of strokes) { s.set(Math.min(1, Math.max(0, left / s.len))); left -= s.len }
  })
  track(T.script + T.scriptDur - 0.12, 0.28, EASE.soft, pen(`M${DOT[0]}L${DOT[1]}`, 27, sm, 'round'))
  full(sm, T.script + T.scriptDur + 0.1)
  image(images.manila, art, { mask: `url(#${ids.script})` })

  // 5 · the emblem makes room
  const [gx, gy] = data.glide
  track(T.glide, T.glideDur, EASE.glide, (k) => mark.setAttribute('transform', `translate(${gx * (1 - k)} ${gy * (1 - k)})`))

  // 6 · the wordmark
  if (lockup.divider) {
    const v = lockup.divider
    const r = el('rect', { x: v.x, width: v.width, fill: v.fill }, live)
    track(T.divider, 0.6, EASE.rise, (k) => {
      r.setAttribute('y', String(v.y + (v.height * (1 - k)) / 2))
      r.setAttribute('height', String(v.height * k))
      r.setAttribute('opacity', String(v.opacity * Math.min(1, k * 2)))
    })
  }
  const wg = el('g', {}, live)
  word.letters.forEach((L, i) => {
    const p = el('path', { d: L.d, fill: word.fill }, wg)
    const at = T.word + i * 0.03
    track(at, 0.62, EASE.letter, (k) => p.setAttribute('transform', `translate(0 ${word.lift * (1 - k)})`))
    track(at, 0.42, EASE.soft, (k) => p.setAttribute('opacity', String(k)))
  })
  const settled = T.word + (word.letters.length - 1) * 0.03 + 0.62

  // the official lockup, untouched: what the reveal lands on
  const rest = el('g', { visibility: 'hidden' }, stage)
  el('image', { href: images.official, x: emblem.x, y: emblem.y, width: emblem.w, height: emblem.h, preserveAspectRatio: 'none' }, rest)
  if (lockup.divider) el('rect', lockup.divider as unknown as Attrs, rest)
  for (const d of lockup.paths) el('path', { d, fill: word.fill }, rest)

  const show = (done: boolean) => {
    live.setAttribute('visibility', done ? 'hidden' : 'visible')
    live.style.display = done ? 'none' : ''
    rest.setAttribute('visibility', done ? 'visible' : 'hidden')
  }
  const seek = (t: number) => {
    const done = t >= settled
    if (!done) for (const f of tracks) f(t)
    show(done)
  }
  seek(0)
  return { settled, seek, showStatic: () => show(true) }
}
