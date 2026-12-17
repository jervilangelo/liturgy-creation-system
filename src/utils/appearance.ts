export const modes = ['light', 'dark', 'system'] as const
export type Mode = typeof modes[number]

export function modeFrom(value: string | null): Mode {
  return value === 'system' || value === 'dark' ? value : 'light'
}

export function resolveMode(mode: Mode, prefersDark: boolean) {
  return mode === 'system' ? (prefersDark ? 'dark' : 'light') : mode
}

/**
 * The design themes. Each is a set of semantic token overrides in themes.css, keyed by id;
 * adding one means a registry entry here and a token block there, nothing per component.
 */
export const themes = [
  { id: 'classic', name: 'macOS Classic', note: 'Neutral, native, gold accents' },
  { id: 'glass', name: 'Liquid Glass', note: 'Translucent, layered, floating' },
  { id: 'heritage', name: 'ECC Heritage', note: 'Ivory, cream and antique gold' },
  { id: 'mono', name: 'Monochrome', note: 'Black, white and fine lines' },
  { id: 'nordic', name: 'Nordic', note: 'Cool slate and muted blue' },
  { id: 'midnight', name: 'Midnight', note: 'Graphite and champagne gold' },
] as const
export type Theme = (typeof themes)[number]['id']
export const DEFAULT_THEME: Theme = 'classic'

/** Unknown or missing values fall back to macOS Classic, so existing users keep today's look. */
export function themeFrom(value: string | null): Theme {
  return themes.some((t) => t.id === value) ? (value as Theme) : DEFAULT_THEME
}
