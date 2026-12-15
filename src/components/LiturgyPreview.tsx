import { Fragment } from 'react'
import type { RenderedLine } from '../utils/formatLiturgy'

interface Props {
  blocks: RenderedLine[][]
}

/**
 * Shows the exact text that will be copied: the same lines, the same blank lines.
 * Empty fields are only dimmed; no placeholder text is added.
 */
export function LiturgyPreview({ blocks }: Props) {
  return (
    <div
      aria-label="Liturgy preview"
      className="whitespace-pre-wrap break-words text-[14px] leading-[1.65] text-ink"
    >
      {blocks.map((block, b) => (
        <Fragment key={b}>
          {b > 0 && '\n'}
          {block.map((line, l) => (
            <Fragment key={l}>
              <span className={line.empty ? 'text-faint' : undefined}>{line.text}</span>
              {(l < block.length - 1 || b < blocks.length - 1) && '\n'}
            </Fragment>
          ))}
        </Fragment>
      ))}
    </div>
  )
}
