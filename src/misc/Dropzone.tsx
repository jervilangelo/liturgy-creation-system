import { Upload } from 'lucide-react'
import { useId, useRef, useState } from 'react'

/** A file drop area that is also a button: drag a file in, or click (or press Enter) to browse. */
export function Dropzone({ accept, label, hint, busy, onFile }: {
  accept: string
  label: string
  hint: string
  busy?: string
  onFile: (file: File) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const id = useId()
  return (
    <div
      className={'misc-drop' + (over ? ' is-over' : '')}
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        const file = e.dataTransfer.files[0]
        if (file) onFile(file)
      }}
    >
      <input
        ref={input}
        id={id}
        type="file"
        accept={accept}
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) onFile(file)
        }}
      />
      <label htmlFor={id} aria-busy={!!busy}>
        <Upload aria-hidden="true" size={20} strokeWidth={1.75} />
        <strong>{busy ?? label}</strong>
        <span>{busy ? 'One moment.' : hint}</span>
      </label>
    </div>
  )
}
