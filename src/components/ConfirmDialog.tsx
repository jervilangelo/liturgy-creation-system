import { useEffect, useId, useRef, type ReactNode } from 'react'
import { primaryButton, secondaryButton } from './ActionButtons'

interface Props {
  open: boolean
  title: string
  message: string
  confirmLabel: string
  children?: ReactNode
  /** Keeps the confirm button off until the dialog's own checks are met. */
  confirmDisabled?: boolean
  /** Width class, for dialogs with more to show. */
  width?: string
  onConfirm: () => void
  onCancel: () => void
}

export function ConfirmDialog({ open, title, message, confirmLabel, children, confirmDisabled = false, width = 'max-w-sm', onConfirm, onCancel }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        onCancel()
      }}
      onClick={(e) => e.target === ref.current && onCancel()}
      aria-labelledby={titleId}
      className={`m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-y-auto ${width} rounded-lg bg-surface p-5 text-ink shadow-[0_12px_32px_rgba(0,0,0,0.14)] backdrop:bg-black/30`}
    >
      <h2 id={titleId} className="text-base font-semibold">
        {title}
      </h2>
      <p className="mt-2 text-sm text-muted">{message}</p>
      {children}
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <button type="button" className={secondaryButton} onClick={onCancel} autoFocus>
          Cancel
        </button>
        <button type="button" className={primaryButton} onClick={onConfirm} disabled={confirmDisabled}>
          {confirmLabel}
        </button>
      </div>
    </dialog>
  )
}
