/**
 * Session access for the protected server endpoints.
 * Returns null until Supabase Auth is added (Phase 4); the server then refuses writes,
 * so no Google Sheets update can happen without a signed-in, allowed user.
 */
export async function getAccessToken(): Promise<string | null> {
  return null
}
