import { Monitor, Moon, Sun } from 'lucide-react'
import { useId, useRef } from 'react'
import { DEFAULT_THEME, modes, themes, type Mode, type Theme } from '../utils/appearance'
import { resetAppearance, setAppearance, setTheme, useAppearance, useTheme } from '../services/appearance'

const options = {
  light: { label: 'Light', title: 'Light Mode', icon: Sun },
  dark: { label: 'Dark', title: 'Dark Mode', icon: Moon },
  system: { label: 'System', title: 'System Default', icon: Monitor },
}

/** A miniature window drawn with the theme's own tokens, in the current light or dark appearance. */
function Swatch({ theme }: { theme: Theme }) {
  return (
    <span className="swatch" data-theme-swatch={theme} aria-hidden="true">
      <span className="swatch-rail">
        <i />
        <i />
        <i />
        <i />
      </span>
      <span className="swatch-main">
        <b />
        <span className="swatch-card">
          <i />
          <i />
          <u />
        </span>
      </span>
    </span>
  )
}

/**
 * Appearance & Theme: the design theme and Light / Dark / System are independent, apply at once
 * and are remembered on this device only.
 */
export function Appearance() {
  const mode = useAppearance()
  const theme = useTheme()
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const popover = useRef<HTMLDivElement>(null)
  const Icon = options[mode].icon
  const themeName = themes.find((t) => t.id === theme)!.name
  const close = () => {
    popover.current?.hidePopover()
    trigger.current?.focus({ preventScroll: true })
  }
  return (
    <div className="appearance">
      <button
        ref={trigger}
        type="button"
        className="appearance-trigger"
        aria-label="Appearance and theme"
        aria-haspopup="dialog"
        title={`${themeName} · ${options[mode].title}`}
        popoverTarget={id}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            popover.current?.showPopover()
          }
        }}
      >
        <Icon size={18} strokeWidth={1.75} aria-hidden />
      </button>
      <div
        ref={popover}
        id={id}
        popover="auto"
        role="dialog"
        aria-label="Appearance and theme"
        className="appearance-menu theme-menu"
        onBeforeToggle={(e) => {
          if (e.newState !== 'open' || !trigger.current) return
          const bounds = trigger.current.getBoundingClientRect()
          e.currentTarget.style.top = bounds.bottom + 6 + 'px'
          // Under the trigger, but never past either edge of a narrow screen.
          const width = Math.min(372, innerWidth - 24)
          e.currentTarget.style.right = Math.min(Math.max(12, innerWidth - bounds.right), innerWidth - width - 12) + 'px'
        }}
        onToggle={(e) => {
          if (e.newState === 'open') popover.current?.querySelector<HTMLElement>('input:checked')?.focus({ preventScroll: true })
        }}
        onBlur={(e) => {
          if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) popover.current?.hidePopover()
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            close()
          }
        }}
      >
        <fieldset>
          <legend>Theme</legend>
          <div className="theme-grid">
            {themes.map((t) => (
              <label key={t.id} className="theme-option" title={t.note}>
                <input type="radio" name={id + '-theme'} value={t.id} checked={theme === t.id} onChange={() => setTheme(t.id)} />
                <Swatch theme={t.id} />
                <span>{t.name}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend>Appearance</legend>
          <div className="mode-options">
            {modes.map((value: Mode) => {
              const { icon: Glyph, label, title } = options[value]
              return (
                <label key={value} className="mode-option" title={title}>
                  <input type="radio" name={id + '-mode'} value={value} checked={mode === value} onChange={() => setAppearance(value)} />
                  <Glyph size={16} strokeWidth={1.75} aria-hidden />
                  {label}
                </label>
              )
            })}
          </div>
        </fieldset>
        <button type="button" className="theme-reset" disabled={theme === DEFAULT_THEME && mode === 'light'} onClick={resetAppearance}>
          Reset to Default
        </button>
      </div>
    </div>
  )
}
