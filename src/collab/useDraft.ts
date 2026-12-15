import { useLiturgyDraft } from '../hooks/useLiturgyDraft'
import { supabase } from '../lib/supabase'
import { useSharedDraft } from './useSharedDraft'

/** The open prototype keeps its device-only draft; production uses the shared live draft. */
function useLocalDraft(_editorName: string | null) {
  return { ...useLiturgyDraft(), collab: null }
}

export const useDraft: (editorName: string | null) => ReturnType<typeof useSharedDraft> | ReturnType<typeof useLocalDraft> =
  supabase ? useSharedDraft : useLocalDraft
