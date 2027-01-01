import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import type { StoredCapture } from '../capture/captureStore'
import { resultLabel } from '../capture/result'
import { fitScale, layoutImage, panView, zoomAt, type Size, type ZoomView } from '../capture/zoom'
import { Button } from './kit'

const START: ZoomView = { zoom: 1, cx: 0.5, cy: 0.5 }

/** Full-screen compare view. Zoom and position stay the same when the photo changes. */
export function PhotoViewer({ items, startId, onClose }: { items: readonly StoredCapture[]; startId: string; onClose: () => void }) {
  const [id, setId] = useState(startId)
  const [view, setView] = useState(START)
  const [box, setBox] = useState<Size>({ width: 0, height: 0 })
  const area = useRef<HTMLDivElement>(null)
  const closeButton = useRef<HTMLDivElement>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const item = items.find((c) => c.result.id === id) ?? items.at(-1)

  useLayoutEffect(() => {
    const measure = () => area.current && setBox({ width: area.current.clientWidth, height: area.current.clientHeight })
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [])

  useEffect(() => {
    const before = document.activeElement
    closeButton.current?.querySelector('button')?.focus()
    return () => {
      if (before instanceof HTMLElement) before.focus({ preventScroll: true })
    }
  }, [])

  if (!item) return null
  const image: Size = { width: item.result.decodedWidth ?? 1, height: item.result.decodedHeight ?? 1 }
  const layout = box.width > 0 ? layoutImage(image, box, view) : null
  const middle = { x: box.width / 2, y: box.height / 2 }
  const pixelZoom = box.width > 0 ? 1 / (fitScale(image, box) * (window.devicePixelRatio || 1)) : 1

  function onMove(event: PointerEvent) {
    const map = pointers.current
    const old = map.get(event.pointerId)
    if (!old) return
    const rect = area.current?.getBoundingClientRect()
    const now = { x: event.clientX - (rect?.left ?? 0), y: event.clientY - (rect?.top ?? 0) }
    map.set(event.pointerId, now)
    const other = [...map].find(([key]) => key !== event.pointerId)?.[1]
    if (!other) {
      setView((v) => panView(image, box, v, now.x - old.x, now.y - old.y))
      return
    }
    const before = Math.hypot(old.x - other.x, old.y - other.y)
    const after = Math.hypot(now.x - other.x, now.y - other.y)
    const centre = { x: (now.x + other.x) / 2, y: (now.y + other.y) / 2 }
    setView((v) => zoomAt(image, box, panView(image, box, v, (now.x - old.x) / 2, (now.y - old.y) / 2), v.zoom * (after / Math.max(1, before)), centre))
  }
  const forget = (event: PointerEvent) => pointers.current.delete(event.pointerId)

  return (
    <div className="viewer" role="dialog" aria-modal="true" aria-label="Compare photos" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="viewer-top" ref={closeButton}>
        <span>
          {resultLabel(item.result)}
          <br />
          <span className="muted">
            {image.width} x {image.height}, zoom {view.zoom.toFixed(1)}
          </span>
        </span>
        <Button variant="primary" onClick={onClose}>
          Close
        </Button>
      </div>
      <div
        className="viewer-area"
        ref={area}
        onPointerDown={(event) => {
          const rect = event.currentTarget.getBoundingClientRect()
          event.currentTarget.setPointerCapture?.(event.pointerId)
          pointers.current.set(event.pointerId, { x: event.clientX - rect.left, y: event.clientY - rect.top })
        }}
        onPointerMove={onMove}
        onPointerUp={forget}
        onPointerCancel={forget}
      >
        {layout && <img src={item.url} alt={`Photo ${resultLabel(item.result)}`} draggable={false} style={layout} />}
      </div>
      <div className="viewer-bottom">
        <div className="viewer-row">
          <Button aria-label="Zoom out" onClick={() => setView((v) => zoomAt(image, box, v, v.zoom / 1.6, middle))}>
            −
          </Button>
          <Button onClick={() => setView(START)}>Fit</Button>
          <Button onClick={() => setView((v) => zoomAt(image, box, v, pixelZoom, middle))}>1:1</Button>
          <Button aria-label="Zoom in" onClick={() => setView((v) => zoomAt(image, box, v, v.zoom * 1.6, middle))}>
            +
          </Button>
        </div>
        <div className="viewer-row viewer-tabs">
          {items.map((c) => (
            <button key={c.result.id} type="button" aria-pressed={c === item} onClick={() => setId(c.result.id)}>
              {resultLabel(c.result)}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

/** Small photos. A tap opens the compare view. */
export function Thumbnails({ items }: { items: readonly StoredCapture[] }) {
  const [openId, setOpenId] = useState<string | null>(null)
  if (items.length === 0) return <p className="muted">No photo in memory yet.</p>
  return (
    <>
      <div className="thumbs">
        {items.map((c) => (
          <button key={c.result.id} type="button" onClick={() => setOpenId(c.result.id)}>
            <img src={c.url} alt="" />
            <span>{resultLabel(c.result)}</span>
          </button>
        ))}
      </div>
      <p className="muted">Tap a photo to zoom and compare. Photos stay in memory only. They disappear when the app closes.</p>
      {openId && <PhotoViewer items={items} startId={openId} onClose={() => setOpenId(null)} />}
    </>
  )
}
