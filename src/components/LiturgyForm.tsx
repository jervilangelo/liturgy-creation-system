import { FIELDS } from '../config/templates'
import type { FieldId, FieldValues, LiturgyTemplate, TemplateBlock } from '../types/liturgy'
import { FieldInput } from './FieldInput'

interface Props {
  template: LiturgyTemplate
  values: FieldValues
  onChange: (id: FieldId, value: string) => void
  onClear: (id: FieldId) => void
}

/**
 * Renders the editable fields in the same order and paragraphs as the liturgy itself.
 * Fixed elements appear as quiet, non-editable rows so the sequence stays legible.
 */
export function LiturgyForm({ template, values, onChange, onClear }: Props) {
  const worship = template.blocks.filter((b) => !b.assignments)
  const assignments = template.blocks.filter((b) => b.assignments)

  const renderBlock = (block: TemplateBlock, key: number) => (
    <div key={key} className="space-y-4">
      {block.lines.map((line, i) => {
        if (line.type === 'date') return null
        if (line.type === 'fixed') {
          return (
            <div
              key={i}
              className="flex items-center justify-between gap-3 rounded-md bg-raised px-3 py-2.5 text-sm text-muted"
            >
              <span>{line.text}</span>
              <span className="text-xs text-faint">Fixed</span>
            </div>
          )
        }
        const field = FIELDS[line.field]
        return (
          <FieldInput
            key={line.field}
            field={field}
            label={line.label}
            value={values[line.field] ?? ''}
            onChange={(v) => onChange(line.field, v)}
            onClear={() => onClear(line.field)}
          />
        )
      })}
    </div>
  )

  return (
    <>
      <section aria-labelledby="worship-heading" className="rounded-lg border border-line bg-surface p-4 sm:p-5">
        <h2 id="worship-heading" className="text-base font-semibold">
          Order of worship
        </h2>
        <p className="mt-1 text-sm text-muted">Songs and Scripture passages, in service order.</p>
        <div className="mt-5 divide-y divide-rule">
          {worship.map((block, i) => (
            <div key={i} className="py-5 first:pt-0 last:pb-0">
              {renderBlock(block, i)}
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="assignments-heading" className="rounded-lg border border-line bg-surface p-4 sm:p-5">
        <h2 id="assignments-heading" className="text-base font-semibold">
          Service assignments
        </h2>
        <div className="mt-5">{assignments.map(renderBlock)}</div>
      </section>
    </>
  )
}
