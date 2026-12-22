import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { claimLogoIntro, loadReveal, logoIntroPending } from '../brand/logoIntro'
import { mountReveal } from '../brand/logoReveal'
import { APP_NAME } from '../config/brand'
import { useDark } from '../services/appearance'

/**
 * The ECCM Workspace logo with its official reveal animation.
 *
 * - mode "loop": plays, holds the finished logo for `holdMs`, plays again (sign-in screen).
 * - mode "once": plays once per sign-in, then stays still (sidebar); see brand/logoIntro.ts.
 *
 * The reveal is the animation's own engine drawing transparent SVG, so it sits on any background
 * and lands exactly on the official lockup. It plays only in light appearances: the brand guide
 * keeps the bare logo off dark surfaces, so dark ones show the plated static logo. Reduced motion,
 * a failed load or a hidden element all show the static logo, which has the same frame and size.
 */
type Variant = 'horizontal' | 'stacked'
const brand = (file: string) => `${import.meta.env.BASE_URL}brand/${file}`
const STATIC: Record<Variant, Record<'light' | 'dark', { src: string; srcSet: string }>> = {
  stacked: {
    light: { src: brand('login-logo_on-light@2x.png'), srcSet: `${brand('login-logo_on-light@2x.png')} 2x` },
    dark: { src: brand('login-logo_on-dark@2x.png'), srcSet: `${brand('login-logo_on-dark@2x.png')} 2x` },
  },
  horizontal: {
    light: { src: brand('horizontal-on-light@2x.png'), srcSet: `${brand('horizontal-on-light@2x.png')} 2x, ${brand('horizontal-on-light@3x.png')} 3x` },
    dark: { src: brand('horizontal-on-dark@2x.png'), srcSet: `${brand('horizontal-on-dark@2x.png')} 2x, ${brand('horizontal-on-dark@3x.png')} 3x` },
  },
}

/**
 * Each lockup's own coordinate system (its master SVG viewBox). It is on the drawing from the first
 * render, so the artwork always scales into its box, in every engine, before and after the
 * animation data arrives; mountReveal sets the same viewBox.
 */
const VIEWBOX: Record<Variant, { box: string; align: string }> = {
  stacked: { box: '0 0 344.66 336.28', align: 'xMidYMid meet' },
  horizontal: { box: '0 0 937.85 256', align: 'xMinYMid meet' },
}

const reducedQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null
const subscribeReduced = (fn: () => void) => {
  reducedQuery?.addEventListener('change', fn)
  return () => reducedQuery?.removeEventListener('change', fn)
}
const useReducedMotion = () => useSyncExternalStore(subscribeReduced, () => !!reducedQuery?.matches)

export function AnimatedLogo({ variant, mode, holdMs = 5000, className = '' }: {
  variant: Variant
  mode: 'loop' | 'once'
  holdMs?: number
  className?: string
}) {
  const dark = useDark()
  const reduced = useReducedMotion()
  // "once": decided when this logo first appears, so later renders never replay it.
  const [wanted] = useState(() => mode === 'loop' || logoIntroPending())
  const [finished, setFinished] = useState(false)
  const [failed, setFailed] = useState(false)
  const box = useRef<HTMLSpanElement>(null)
  const svg = useRef<SVGSVGElement>(null)
  const animate = wanted && !finished && !failed && !reduced && !dark
  const still = STATIC[variant][dark ? 'dark' : 'light']

  useEffect(() => {
    if (!animate) return
    let alive = true
    let frame = 0
    let hold = 0
    let visible = false
    let reveal: ReturnType<typeof mountReveal> | null = null
    let started = false

    /** data-state on the drawing: waiting, playing or rest (for inspection and tests). */
    const mark = (state: string) => svg.current?.setAttribute('data-state', state)
    const stop = () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(hold)
    }
    const run = () => {
      if (!reveal || !visible || document.hidden) return
      stop()
      if (mode === 'once') {
        if (started) return
        claimLogoIntro()
      }
      started = true
      const r = reveal
      mark('playing')
      const t0 = performance.now()
      const tick = (now: number) => {
        const t = (now - t0) / 1000
        r.seek(t)
        if (t < r.settled) {
          frame = requestAnimationFrame(tick)
          return
        }
        r.seek(r.settled) // complete: the official lockup at rest
        mark('rest')
        if (mode === 'loop') hold = window.setTimeout(run, holdMs)
        else void preloadStill().then(() => alive && setFinished(true))
      }
      frame = requestAnimationFrame(tick)
    }
    // The still logo replaces the finished reveal only once it is decoded, so nothing blinks.
    const preloadStill = () => {
      const img = new Image()
      img.srcset = still.srcSet
      img.src = still.src
      return img.decode().catch(() => {})
    }

    loadReveal(variant).then(
      (data) => {
        if (!alive || !svg.current) return
        reveal = mountReveal(svg.current, data)
        mark('waiting')
        run()
      },
      () => alive && setFailed(true),
    )

    // Play only while the logo can be seen: not in a closed drawer or a background tab.
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      if (visible) {
        if (mode === 'loop' || !started) run()
      } else if (mode === 'loop') stop()
    })
    if (box.current) observer.observe(box.current)
    const onVisibility = () => {
      if (document.hidden) {
        if (mode === 'loop') stop()
      } else if (mode === 'loop' || !started) run()
    }
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      alive = false
      stop()
      observer.disconnect()
      document.removeEventListener('visibilitychange', onVisibility)
      // Left mid-reveal (theme change, navigation): it has had its turn this sign-in.
      if (mode === 'once' && started) setFinished(true)
    }
  }, [animate, variant, mode, holdMs, still.src, still.srcSet])

  return (
    <span ref={box} role="img" aria-label={APP_NAME} className={`animated-logo animated-logo-${variant} ${className}`}>
      {animate ? (
        <svg ref={svg} viewBox={VIEWBOX[variant].box} preserveAspectRatio={VIEWBOX[variant].align} width="100%" height="100%" aria-hidden="true" focusable="false" className="animated-logo-art" />
      ) : (
        <img src={still.src} srcSet={still.srcSet} alt="" draggable={false} className="animated-logo-art" />
      )}
    </span>
  )
}
