import { useEffect, useRef } from 'react'
import { exposureService } from '../exposure/exposureService'
import { useSnapshot } from './services'

/** Marks clipped highlights. The canvas has the shape of the frame, so CSS object-fit aligns it with the video. */
export function ExposureOverlay({ className }: { className: string }) {
  const { mask, stats, overlay } = useSnapshot(exposureService)
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    if (!canvas || !mask || !stats || mask.length !== stats.width * stats.height * 4) return
    canvas.width = stats.width
    canvas.height = stats.height
    canvas.getContext('2d')?.putImageData(new ImageData(mask, stats.width, stats.height), 0, 0)
  }, [mask, stats])
  return overlay && mask ? <canvas ref={ref} className={className} aria-hidden="true" /> : null
}
