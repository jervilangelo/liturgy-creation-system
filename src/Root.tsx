/*
 * ECCM Workspace
 * Copyright (c) 2026. All rights reserved.
 * Proprietary software intended for authorized internal use by ECC Manila. Unauthorized copying,
 * redistribution, scraping, automated data extraction, and commercial use are prohibited.
 */import type { Session } from '@supabase/supabase-js'
import { lazy, Suspense, useEffect, useState } from 'react'
import App from './App'
import { LoadingScreen } from './components/LoadingScreen'
import { ModuleShell } from './components/ModuleLoading'
import { LoginPage } from './components/LoginPage'
import { KIDS_MINISTRY_AVAILABLE } from '../shared/kids'
import { useModule, type Module } from './lib/router'
import { supabase } from './lib/supabase'
import { signOut } from './services/auth'
import { setLogoIntroSession } from './brand/logoIntro'
import { startVolunteerSync } from './services/volunteers'

// A module whose code cannot be downloaded says so inside its own frame, with Try Again.
const failedShell = (module: Module) => ({
  default: ({ onSignOut }: { onSignOut?: () => void }) => <ModuleShell module={module} onSignOut={onSignOut} failed />,
})
const loadWorship = () => import('./pages/WorshipPage')
const loadSuggestions = () => import('./pages/SongSuggestionPage')
const loadBulletin = () => import('./pages/BulletinPage')
const loadStudy = () => import('./pages/StudyAreaPage')
const loadReview = () => import('./pages/ServiceReviewPage')
const loadMisc = () => import('./pages/MiscellaneousPage')
const loadResources = () => import('./pages/ResourcesPage')
// Kids Ministry is a work in progress: its notice loads in place of the workspace until it is ready.
const loadKids = () => (KIDS_MINISTRY_AVAILABLE ? import('./pages/KidsMinistryPage') : import('./pages/KidsComingSoon'))
const WorshipPage = lazy(() => loadWorship().catch(() => failedShell('worship')))
const SongSuggestionPage = lazy(() => loadSuggestions().catch(() => failedShell('suggestions')))
const BulletinPage = lazy(() => loadBulletin().catch(() => failedShell('bulletin')))
const StudyAreaPage = lazy(() => loadStudy().catch(() => failedShell('study')))
const MiscellaneousPage = lazy(() => loadMisc().catch(() => failedShell('misc')))
const KidsMinistryPage = lazy(() => loadKids().catch(() => failedShell('kids')))
const ResourcesPage = lazy(() => loadResources().catch(() => failedShell('resources')))
const ServiceReviewPage = lazy(() => loadReview().catch(() => failedShell('review')))

/** Production restores the stored session before deciding whether to show sign-in. */
export default function Root() {
  const [session, setSession] = useState<Session | null | undefined>()
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!supabase) return
    let restoring = true
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      if (event === 'INITIAL_SESSION') return // getSession also reports restoration errors
      restoring = false
      setSession(next)
    })
    supabase.auth.getSession().then(({ data, error }) => {
      if (!restoring) return
      if (error) setFailed(true)
      else setSession(data.session)
    }).catch(() => {
      if (restoring) setFailed(true)
    })
    return () => {
      restoring = false
      data.subscription.unsubscribe()
    }
  }, [])

  if (!supabase) return <App />
  if (session === undefined) return <LoadingScreen session status={failed ? 'failed' : 'loading'} />
  if (!session) return <LoginPage />
  // Identifies this sign-in for the sidebar logo, which plays its reveal once per sign-in.
  setLogoIntroSession(`${session.user.id}:${session.user.last_sign_in_at ?? ''}`)
  return <Workspace key={session.user.id} />
}

function Workspace() {
  const module = useModule()
  // Service Leader and Reader lists from the Admin Console, kept current while the app is open.
  useEffect(() => startVolunteerSync(), [])
  const independent = module === 'study' || module === 'worship' || module === 'suggestions' || module === 'bulletin' || module === 'misc' || module === 'kids' || module === 'resources'
  const [planningMounted, setPlanningMounted] = useState(!independent)
  if (!independent && !planningMounted) setPlanningMounted(true)
  const onSignOut = () => void signOut()

  // Fetch the other modules' code while the app is idle, so switching to them is quick.
  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((fn: () => void) => window.setTimeout(fn, 1500))
    const cancel = window.cancelIdleCallback ?? window.clearTimeout
    const id = idle(() => {
      for (const load of [loadWorship, loadSuggestions, loadReview, loadStudy, loadBulletin, loadMisc, loadKids, loadResources]) void load().catch(() => {})
    })
    return () => cancel(id)
  }, [])

  return (
    <>
      {/* Keep planning mounted to preserve the draft and live connection across modules. */}
      {planningMounted && <div hidden={module !== 'planning'}>
        <App onSignOut={onSignOut} module="planning" active={module === 'planning'} />
      </div>}
      {module === 'worship' && <Suspense fallback={<ModuleShell module="worship" onSignOut={onSignOut} className="worship" />}>
        <WorshipPage onSignOut={onSignOut} />
      </Suspense>}
      {module === 'suggestions' && <Suspense fallback={<ModuleShell module="suggestions" onSignOut={onSignOut} className="suggestions-page" />}>
        <SongSuggestionPage onSignOut={onSignOut} />
      </Suspense>}
      {module === 'bulletin' && <Suspense fallback={<ModuleShell module="bulletin" onSignOut={onSignOut} className="bulletin-module" />}>
        <BulletinPage onSignOut={onSignOut} />
      </Suspense>}
      {module === 'misc' && <Suspense fallback={<ModuleShell module="misc" onSignOut={onSignOut} className="misc-page" />}>
        <MiscellaneousPage onSignOut={onSignOut} />
      </Suspense>}
      {module === 'kids' && <Suspense fallback={<ModuleShell module="kids" onSignOut={onSignOut} className="kids-page" />}>
        <KidsMinistryPage onSignOut={onSignOut} />
      </Suspense>}
      {module === 'resources' && <Suspense fallback={<ModuleShell module="resources" onSignOut={onSignOut} className="resources-page" />}>
        <ResourcesPage onSignOut={onSignOut} />
      </Suspense>}
      {module === 'study' && <Suspense fallback={<ModuleShell module="study" onSignOut={onSignOut} className="study-page" />}>
        <StudyAreaPage onSignOut={onSignOut} />
      </Suspense>}
      {module === 'review' && <Suspense fallback={<ModuleShell module="review" onSignOut={onSignOut} className="review-page" />}>
        <ServiceReviewPage onSignOut={onSignOut} />
      </Suspense>}
    </>
  )
}
