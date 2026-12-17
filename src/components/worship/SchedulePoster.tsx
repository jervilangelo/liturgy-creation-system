import { useEffect, useRef, useState } from 'react'
import { heading, type Services } from '../../utils/worship'
import { draw } from './poster'
export function SchedulePoster({ rows }: { rows: Services }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (canvas.current) void draw(canvas.current, rows).catch(() => setError(true))
    })
    return () => cancelAnimationFrame(frame)
  }, [rows])
  return error ? (
    <p role="alert">Could not load the church logo.</p>
  ) : (
    <canvas ref={canvas} width={2160} height={2700} className="music-poster" aria-label={heading} />
  )
}
