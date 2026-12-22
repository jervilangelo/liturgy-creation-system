/**
 * A form field's label: the label, its optional hint ("Song 4") and an optional muted
 * description of the song's role, e.g. "(Confession Song)". Presentation only: the description is
 * never part of a value, a title, a search or any generated liturgy. It wraps on narrow screens.
 */
export function FieldLabel({ htmlFor, label, hint, role }: { htmlFor: string; label: string; hint?: string; role?: string }) {
  return (
    <label htmlFor={htmlFor} className="field-label flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm font-medium">
      <span>{label}</span>
      {hint && !label.toLowerCase().endsWith(hint.toLowerCase()) && <span className="text-xs font-normal text-faint">{hint}</span>}
      {role && <span className="field-role text-xs font-normal text-muted">({role})</span>}
    </label>
  )
}