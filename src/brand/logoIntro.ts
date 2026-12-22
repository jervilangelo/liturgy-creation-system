import type { RevealData } from './logoReveal'

/**
 * The sidebar logo plays its reveal once per sign-in. A sign-in is identified by the user and the
 * time Supabase recorded it, which changes on every new sign-in but not on token refreshes, so
 * reloads, new tabs and module changes don't replay it, and signing out and in again does.
 */
const STORE = 'eccm.logoIntro'
let session = ''
let played = ''

export function setLogoIntroSession(key: string) {
  session = key
}

export function logoIntroPending(): boolean {
  if (!session || played === session) return false
  try {
    return localStorage.getItem(STORE) !== session
  } catch {
    return true
  }
}

export function claimLogoIntro() {
  played = session
  try {
    localStorage.setItem(STORE, session)
  } catch {
    /* Private browsing may block storage; this page still remembers. */
  }
}

/** Timeline data and images for a variant, loaded and decoded once per page. */
const cache = new Map<string, Promise<RevealData>>()
const asset = (file: string) => `${import.meta.env.BASE_URL}brand/animated/${file}`

export function loadReveal(variant: 'horizontal' | 'stacked'): Promise<RevealData> {
  let pending = cache.get(variant)
  if (!pending) {
    pending = (async () => {
      const res = await fetch(asset(`${variant}.json`))
      if (!res.ok) throw new Error(`logo animation ${res.status}`)
      const data = (await res.json()) as RevealData
      const images = Object.fromEntries(Object.entries(data.images).map(([k, f]) => [k, asset(f)])) as RevealData['images']
      // Decode every layer first, so no part of the logo pops in mid-animation.
      await Promise.all(Object.values(images).map((src) => {
        const img = new Image()
        img.src = src
        return img.decode()
      }))
      return { ...data, images }
    })()
    pending.catch(() => cache.delete(variant))
    cache.set(variant, pending)
  }
  return pending
}
