/** Shared display helpers for the admin pages (kept apart from components for fast refresh). */
export const when = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—'

export type Tone = 'ok' | 'warn' | 'bad' | 'muted' | 'info'

export const STATUS_TONE: Record<string, Tone> = {
  operational: 'ok', degraded: 'warn', unavailable: 'bad', not_configured: 'muted', unknown: 'muted',
  succeeded: 'ok', failed: 'bad', pending: 'warn', running: 'info',
  high: 'bad', medium: 'warn', low: 'info', info: 'muted', informational: 'muted',
}
export const STATUS_TEXT: Record<string, string> = {
  operational: 'Operational', degraded: 'Degraded', unavailable: 'Unavailable', not_configured: 'Not Configured', unknown: 'Unknown',
  succeeded: 'Succeeded', failed: 'Failed', pending: 'Pending', running: 'In progress',
}
