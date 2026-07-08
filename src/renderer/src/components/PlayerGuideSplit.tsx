import { useCallback, useRef, useState } from 'react'
import { ChevronUp } from 'lucide-react'
import Guide from '@renderer/components/guide/Guide'
import StreamPlayer from '@renderer/components/StreamPlayer'
import type { Stream } from '@renderer/api/xtream-service'

// Guide height as a fraction of the player+guide area. The divider drags
// freely between MAX and MIN, sticks at MIN, and snaps to a collapsed grab
// bar once the cursor passes another 12.5% below the sticking point.
const GUIDE_MAX = 0.5
const GUIDE_MIN = 0.25
const COLLAPSE_THRESHOLD = GUIDE_MIN - 0.125

type Props = {
  streams: Stream[]
}

export default function PlayerGuideSplit({ streams }: Props): React.JSX.Element {
  const containerRef = useRef<HTMLDivElement>(null)
  const [selectedStream, setSelectedStream] = useState<number | null>(null)
  const [guideFrac, setGuideFrac] = useState(GUIDE_MAX)
  const [collapsed, setCollapsed] = useState(false)

  const closePlayer = useCallback(() => {
    setSelectedStream(null)
    setCollapsed(false)
    setGuideFrac(GUIDE_MAX)
  }, [])

  // Crossing the collapse threshold unmounts the element the drag started on
  // (divider or bar). Chromium then loses the pointerup for that pointer, so
  // capture on the container — which persists through the swap — to guarantee
  // the release event is delivered.
  const startDrag = useCallback((e: React.PointerEvent, source: 'divider' | 'bar') => {
    e.preventDefault()
    containerRef.current?.setPointerCapture(e.pointerId)
    const startY = e.clientY
    let moved = false

    document.body.style.cursor = 'row-resize'
    document.body.style.userSelect = 'none'

    const onMove = (ev: PointerEvent): void => {
      if (Math.abs(ev.clientY - startY) > 3) moved = true
      if (!moved) return
      const rect = containerRef.current?.getBoundingClientRect()
      if (!rect) return
      const raw = (rect.bottom - ev.clientY) / rect.height
      if (raw < COLLAPSE_THRESHOLD) {
        setCollapsed(true)
      } else {
        setCollapsed(false)
        setGuideFrac(Math.min(GUIDE_MAX, Math.max(GUIDE_MIN, raw)))
      }
    }
    const onUp = (ev: PointerEvent): void => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      if (containerRef.current?.hasPointerCapture(ev.pointerId)) {
        containerRef.current.releasePointerCapture(ev.pointerId)
      }
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
      // A click (no real drag) on the collapsed bar restores the even split
      if (source === 'bar' && !moved) {
        setCollapsed(false)
        setGuideFrac(GUIDE_MAX)
      }
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }, [])

  if (selectedStream === null) {
    return (
      <div className="h-full">
        <Guide streams={streams} setStream={setSelectedStream} />
      </div>
    )
  }

  return (
    <div ref={containerRef} className="h-full flex flex-col overflow-hidden">
      <div className="flex-1 min-h-0">
        <StreamPlayer
          key={selectedStream}
          streamId={selectedStream}
          streamName={streams.find((s) => s.stream_id === selectedStream)?.name}
          onClose={closePlayer}
        />
      </div>

      {collapsed ? (
        <div
          onPointerDown={(e) => startDrag(e, 'bar')}
          role="button"
          aria-label="Drag up or click to show the guide"
          className="relative flex-shrink-0 h-14 cursor-row-resize select-none touch-none group"
        >
          <div className="absolute inset-0 bg-gradient-to-b from-transparent to-surface-container-high" />
          <div className="relative h-full flex flex-col items-center justify-end pb-1.5 gap-0.5 text-on-surface-variant group-hover:text-foreground transition-colors">
            <ChevronUp size={16} />
            <span className="text-[11px] font-bold tracking-[0.05em] uppercase">
              Drag up to see the guide
            </span>
          </div>
        </div>
      ) : (
        <>
          <div
            onPointerDown={(e) => startDrag(e, 'divider')}
            role="separator"
            aria-orientation="horizontal"
            aria-label="Resize guide"
            className="flex-shrink-0 h-2 flex items-center justify-center cursor-row-resize select-none touch-none bg-surface-container-high hover:bg-surface-container-highest transition-colors"
          >
            <div className="w-10 h-1 rounded-full bg-on-surface-variant/40" />
          </div>
          <div className="flex-shrink-0 min-h-0" style={{ height: `${guideFrac * 100}%` }}>
            <Guide streams={streams} setStream={setSelectedStream} />
          </div>
        </>
      )}
    </div>
  )
}
