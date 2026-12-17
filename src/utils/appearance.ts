export const modes = ['light', 'dark', 'system'] as const
export type Mode = typeof modes[number]

export function modeFrom(value: string | null): Mode {
  return value === 'system' || value === 'dark' ? value : 'light'
}

export function resolveMode(mode: Mode, prefersDark: boolean) {
  return mode === 'system' ? (prefersDark ? 'dark' : 'light') : mode
}
