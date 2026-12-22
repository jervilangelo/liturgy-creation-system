import { ArrowDown, ArrowUp, ImagePlus, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { primaryButton, secondaryButton } from '../components/ActionButtons'
import { Avatar } from '../components/Avatar'
import { Activity } from '../components/Skeleton'
import { placement, readPicture, renderPicture, type Crop, type ImageKind } from './avatarImage'
import { useAdmin } from './context'
import { loadPlanners, plannerPictureUrl, reorderPlanners, savePlanner, setPlannerPicture, type Planner } from './data'
import { ConfirmDialog } from './LovPage'
import { when } from './tone'
import { Pill } from './ui'

/**
 * Planner Profiles: the names in the workspace's "Who is planning?" dialog. A profile is only a
 * collaboration identity — adding one never creates a login account or a volunteer, and choosing
 * one grants nothing. Pictures are private (signed URLs) and always shown in a circle.
 */
export function PlannersPage() {
  const admin = useAdmin()
  const [planners, setPlanners] = useState<Planner[] | null>(null)
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [naming, setNaming] = useState<Planner | 'new' | null>(null)
  const [picture, setPicture] = useState<Planner | null>(null)
  const [confirm, setConfirm] = useState<{ planner: Planner; kind: 'deactivate' | 'remove-picture' } | null>(null)

  const load = useCallback(async () => {
    try {
      const list = await loadPlanners()
      setPlanners(list)
      setError(null)
      const pairs = await Promise.all(list.filter((p) => p.avatar_path).map(async (p) => [p.avatar_path!, await plannerPictureUrl(p.avatar_path!)] as const))
      setUrls(Object.fromEntries(pairs.filter(([, u]) => u)) as Record<string, string>)
    } catch (e) {
      setError((e as Error).message)
    }
  }, [])
  useEffect(() => {
    let live = true
    loadPlanners().then(async (list) => {
      if (!live) return
      setPlanners(list)
      const pairs = await Promise.all(list.filter((p) => p.avatar_path).map(async (p) => [p.avatar_path!, await plannerPictureUrl(p.avatar_path!)] as const))
      if (live) setUrls(Object.fromEntries(pairs.filter(([, u]) => u)) as Record<string, string>)
    }, (e: Error) => live && setError(e.message))
    return () => {
      live = false
    }
  }, [])

  const act = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true)
    setMessage(null)
    try {
      await fn()
      await load()
      await admin.reloadAudit()
      setMessage(done)
    } catch (e) {
      setMessage((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const active = (planners ?? []).filter((p) => p.is_active)
  const move = (p: Planner, by: number) => {
    const ids = active.map((x) => x.id)
    const i = ids.indexOf(p.id)
    ids.splice(i, 1)
    ids.splice(Math.max(0, Math.min(ids.length, i + by)), 0, p.id)
    void act(() => reorderPlanners([...ids, ...(planners ?? []).filter((x) => !x.is_active).map((x) => x.id)]), 'Order saved.')
  }

  if (error && !planners) return <div className="admin-page"><p role="alert" className="admin-banner is-error">Planner profiles could not be loaded: {error}</p><button type="button" className={secondaryButton} onClick={() => void load()}>Try Again</button></div>
  if (!planners) return <div className="admin-page" aria-busy="true"><p role="status" className="admin-muted"><Activity /> Retrieving planner profiles…</p></div>

  return (
    <div className="admin-page">
      <div className="admin-lov-head">
        <div>
          <p className="admin-muted">The names planners choose in “Who is planning?”. Profiles are collaboration identities only: they never create login accounts, volunteers or ministry roles, and choosing one grants no access.</p>
        </div>
        <button type="button" className={primaryButton} onClick={() => setNaming('new')}><Plus size={15} aria-hidden="true" /> Add Planner</button>
      </div>
      {message && <p role="status" className="admin-banner is-info">{message}</p>}
      <ul className="admin-planners">
        {planners.map((p) => {
          const index = active.findIndex((x) => x.id === p.id)
          return (
            <li key={p.id} className={p.is_active ? undefined : 'is-off'}>
              <Avatar name={p.display_name} src={p.avatar_path ? urls[p.avatar_path] : null} size={48} />
              <div className="admin-planner-text">
                <strong>{p.display_name}</strong>
                <span className="admin-muted">
                  <Pill tone={p.is_active ? 'ok' : 'muted'}>{p.is_active ? 'Active' : 'Inactive'}</Pill> Changed {when(p.updated_at)}
                </span>
              </div>
              <div className="admin-row-actions">
                {p.is_active && <button type="button" className="admin-icon-btn" disabled={busy || index === 0} aria-label={`Move ${p.display_name} up`} onClick={() => move(p, -1)}><ArrowUp size={15} /></button>}
                {p.is_active && <button type="button" className="admin-icon-btn" disabled={busy || index === active.length - 1} aria-label={`Move ${p.display_name} down`} onClick={() => move(p, 1)}><ArrowDown size={15} /></button>}
                <button type="button" className="admin-icon-btn" aria-label={`${p.avatar_path ? 'Replace' : 'Upload'} the picture for ${p.display_name}`} onClick={() => setPicture(p)}><ImagePlus size={15} /></button>
                {p.avatar_path
                  ? <button type="button" className="admin-icon-btn" disabled={busy} aria-label={`Remove the picture for ${p.display_name}`} onClick={() => setConfirm({ planner: p, kind: 'remove-picture' })}><Trash2 size={15} /></button>
                  : <span className="admin-icon-btn is-placeholder" aria-hidden="true" />}
                <button type="button" className="admin-icon-btn" aria-label={`Rename ${p.display_name}`} onClick={() => setNaming(p)}><Pencil size={15} /></button>
                {p.is_active
                  ? <button type="button" className={secondaryButton} disabled={busy} onClick={() => setConfirm({ planner: p, kind: 'deactivate' })}>Deactivate</button>
                  : <button type="button" className={secondaryButton} disabled={busy} onClick={() => void act(() => savePlanner({ id: p.id, name: p.display_name, active: true }), `${p.display_name} is in the list again.`)}>Activate</button>}
              </div>
            </li>
          )
        })}
      </ul>
      <p className="admin-muted">“Other” always stays at the end of the list, for typing a name.</p>

      {naming && (
        <NameDialog
          planner={naming === 'new' ? null : naming}
          onCancel={() => setNaming(null)}
          onSave={(name) => {
            const p = naming
            setNaming(null)
            void act(() => savePlanner(p === 'new' ? { name } : { id: p.id, name, active: p.is_active }), p === 'new' ? `${name} added.` : `Renamed to ${name}.`)
          }}
        />
      )}
      {picture && (
        <PictureDialog
          planner={picture}
          current={picture.avatar_path ? urls[picture.avatar_path] ?? null : null}
          onCancel={() => setPicture(null)}
          onSave={async (blob) => {
            await setPlannerPicture(picture.id, blob)
            setPicture(null)
            await load()
            await admin.reloadAudit()
            setMessage(`Picture saved for ${picture.display_name}. Open workspaces update on their own.`)
          }}
        />
      )}
      {confirm && (
        <ConfirmDialog
          title={confirm.kind === 'deactivate' ? `Deactivate ${confirm.planner.display_name}?` : `Remove ${confirm.planner.display_name}’s picture?`}
          body={confirm.kind === 'deactivate'
            ? 'They will no longer appear in “Who is planning?”. Anyone who chose this name on their device will be asked to choose again. Saved records keep the name.'
            : 'Their initials will show instead. The stored picture is deleted.'}
          action={confirm.kind === 'deactivate' ? 'Deactivate' : 'Remove Picture'}
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            const c = confirm
            setConfirm(null)
            void act(
              () => (c.kind === 'deactivate' ? savePlanner({ id: c.planner.id, name: c.planner.display_name, active: false }) : setPlannerPicture(c.planner.id, null)),
              c.kind === 'deactivate' ? `${c.planner.display_name} deactivated.` : 'Picture removed.',
            )
          }}
        />
      )}
    </div>
  )
}

function NameDialog({ planner, onSave, onCancel }: { planner: Planner | null; onSave: (name: string) => void; onCancel: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [name, setName] = useState(planner?.display_name ?? '')
  useEffect(() => ref.current?.showModal(), [])
  const clean = name.trim().replace(/\s+/g, ' ')
  return (
    <dialog ref={ref} className="admin-dialog" aria-labelledby="planner-name-title" onClose={onCancel}>
      <form onSubmit={(e) => { e.preventDefault(); if (clean) onSave(clean) }}>
        <header><h2 id="planner-name-title">{planner ? 'Rename Planner' : 'Add Planner'}</h2></header>
        <div className="admin-dialog-body">
          <label className="admin-field"><span>Display name</span><input value={name} maxLength={40} autoFocus onChange={(e) => setName(e.target.value)} /></label>
          <p className="admin-muted">Shown in “Who is planning?” and to other planners online. This doesn’t create a login account.</p>
        </div>
        <footer>
          <button type="button" className={secondaryButton} onClick={() => ref.current?.close()}>Cancel</button>
          <button type="submit" className={primaryButton} disabled={!clean || clean === planner?.display_name}>Save</button>
        </footer>
      </form>
    </dialog>
  )
}

const VIEW = 280
/** Choose a picture, then position and zoom it inside the circle. Touch, mouse and keyboard. */
function PictureDialog({ planner, current, onSave, onCancel }: { planner: Planner; current: string | null; onSave: (b: Blob) => Promise<void>; onCancel: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [image, setImage] = useState<{ bitmap: ImageBitmap; kind: ImageKind } | null>(null)
  const [crop, setCrop] = useState<Crop>({ zoom: 1, x: 0, y: 0 })
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const drag = useRef<{ id: number; x: number; y: number; cx: number; cy: number } | null>(null)
  useEffect(() => ref.current?.showModal(), [])
  useEffect(() => () => image?.bitmap.close(), [image])

  // Draws the preview: the whole square, with the circle the workspace will show.
  useEffect(() => {
    const c = canvas.current
    if (!c || !image) return
    const ratio = window.devicePixelRatio || 1
    c.width = c.height = VIEW * ratio
    const ctx = c.getContext('2d')!
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    ctx.clearRect(0, 0, VIEW, VIEW)
    const p = placement(image.bitmap.width, image.bitmap.height, VIEW, crop)
    ctx.drawImage(image.bitmap, p.left, p.top, p.width, p.height)
  }, [image, crop])

  const choose = async (file: File | undefined) => {
    if (!file) return
    setError(null)
    try {
      setImage(await readPicture(file))
      setCrop({ zoom: 1, x: 0, y: 0 })
    } catch (e) {
      setError((e as Error).message)
    }
  }
  const clampCrop = (c: Crop) => (image ? { ...c, ...(({ x, y }) => ({ x, y }))(placement(image.bitmap.width, image.bitmap.height, VIEW, c)) } : c)
  const down = (e: ReactPointerEvent) => {
    if (!image) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, cx: crop.x, cy: crop.y }
  }
  const moveDrag = (e: ReactPointerEvent) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    setCrop((c) => clampCrop({ ...c, x: d.cx + (e.clientX - d.x), y: d.cy + (e.clientY - d.y) }))
  }
  const key = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 20 : 6
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }
    if (moves[e.key]) {
      e.preventDefault()
      setCrop((c) => clampCrop({ ...c, x: c.x + moves[e.key][0], y: c.y + moves[e.key][1] }))
    }
  }
  const save = async () => {
    if (!image) return
    setSaving(true)
    setError(null)
    try {
      // The preview works in VIEW px; the output in 512 px, so offsets scale with it.
      const scale = 512 / VIEW
      await onSave(await renderPicture(image.bitmap, image.kind, { ...crop, x: crop.x * scale, y: crop.y * scale }))
    } catch (e) {
      setError((e as Error).message)
      setSaving(false)
    }
  }

  return (
    <dialog ref={ref} className="admin-dialog admin-crop" aria-labelledby="crop-title" onClose={onCancel}>
      <form onSubmit={(e) => { e.preventDefault(); void save() }}>
        <header><h2 id="crop-title">Picture for {planner.display_name}</h2></header>
        <div className="admin-dialog-body">
          {!image ? (
            <div className="admin-crop-start">
              <Avatar name={planner.display_name} src={current} size={112} />
              <button type="button" className={primaryButton} onClick={() => input.current?.click()}><ImagePlus size={15} aria-hidden="true" /> Choose Picture</button>
              <p className="admin-muted">JPG, PNG or WebP, at least 128 × 128 pixels. Use only photos the person has agreed to share for this purpose.</p>
            </div>
          ) : (
            <div className="admin-crop-work">
              <div className="admin-crop-stage" tabIndex={0} role="application" aria-label="Picture position. Drag, or use the arrow keys, to move it inside the circle."
                onPointerDown={down} onPointerMove={moveDrag} onPointerUp={() => (drag.current = null)} onPointerCancel={() => (drag.current = null)} onKeyDown={key}>
                <canvas ref={canvas} style={{ width: VIEW, height: VIEW }} aria-hidden="true" />
                <span className="admin-crop-mask" aria-hidden="true" />
              </div>
              <div className="admin-crop-side">
                <p className="admin-field-label">Preview</p>
                <div className="admin-crop-previews">
                  <CropPreview bitmap={image.bitmap} crop={crop} size={72} />
                  <CropPreview bitmap={image.bitmap} crop={crop} size={36} />
                  <CropPreview bitmap={image.bitmap} crop={crop} size={24} />
                </div>
                <label className="admin-field">
                  <span>Zoom</span>
                  <input type="range" min={1} max={4} step={0.01} value={crop.zoom} onChange={(e) => setCrop((c) => clampCrop({ ...c, zoom: Number(e.target.value) }))} />
                </label>
                <div className="admin-actions">
                  <button type="button" className={secondaryButton} onClick={() => setCrop({ zoom: 1, x: 0, y: 0 })}><RotateCcw size={14} aria-hidden="true" /> Reset</button>
                  <button type="button" className={secondaryButton} onClick={() => input.current?.click()}>Choose Another</button>
                </div>
              </div>
            </div>
          )}
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => void choose(e.target.files?.[0])} />
          {error && <p role="alert" className="admin-banner is-error">{error}</p>}
        </div>
        <footer>
          <button type="button" className={secondaryButton} onClick={() => ref.current?.close()}>Cancel</button>
          <button type="submit" className={primaryButton} disabled={!image || saving}>{saving ? <><Activity /> Uploading profile picture…</> : 'Save'}</button>
        </footer>
      </form>
    </dialog>
  )
}

function CropPreview({ bitmap, crop, size }: { bitmap: ImageBitmap; crop: Crop; size: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current
    if (!c) return
    const ratio = window.devicePixelRatio || 1
    c.width = c.height = size * ratio
    const ctx = c.getContext('2d')!
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    const p = placement(bitmap.width, bitmap.height, size, { ...crop, x: (crop.x * size) / VIEW, y: (crop.y * size) / VIEW })
    ctx.clearRect(0, 0, size, size)
    ctx.drawImage(bitmap, p.left, p.top, p.width, p.height)
  }, [bitmap, crop, size])
  return <span className="avatar" style={{ '--avatar-size': `${size}px` } as React.CSSProperties}><canvas ref={ref} style={{ width: '100%', height: '100%' }} /></span>
}
