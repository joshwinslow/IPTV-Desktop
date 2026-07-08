import { useCallback, useRef, useState } from 'react'
import { ChevronsUp } from 'lucide-react'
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

  const restoreGuide = useCallback(() => {
    setCollapsed(false)
    setGuideFrac(GUIDE_MAX)
  }, [])

  // Crossing the collapse threshold swaps the guide for the collapsed bar
  // mid-drag; Chromium can lose the pointerup when the DOM shifts under a
  // pressed pointer, so capture on the container — which persists through the
  // swap — to guarantee the release event is delivered.
  const startDrag = useCallback((e: React.PointerEvent) => {
    e.preventDefault()
    containerRef.current?.setPointerCapture(e.pointerId)

    document.body.style.cursor = 'row-resize'
    document.body.style.userSelect = 'none'

    const onMove = (ev: PointerEvent): void => {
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

      <div
        onPointerDown={startDrag}
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize guide"
        className="flex-shrink-0 h-2 flex items-center justify-center cursor-row-resize select-none touch-none bg-surface-container-high hover:bg-surface-container-highest transition-colors"
      >
        <div className="w-10 h-1 rounded-full bg-on-surface-variant/40" />
      </div>

      {collapsed ? (
        <button
          onClick={restoreGuide}
          aria-label="Show guide"
          className="relative flex-shrink-0 h-14 select-none group cursor-pointer"
        >
          <div className="absolute inset-0 bg-gradient-to-b from-transparent to-surface-container-high" />
          <div className="relative h-full flex items-center justify-center gap-2 text-on-surface-variant group-hover:text-foreground transition-colors">
            <ChevronsUp size={20} />
            <span className="text-[13px] font-bold tracking-[0.05em] uppercase">Guide</span>
          </div>
        </button>
      ) : (
        <div className="flex-shrink-0 min-h-0" style={{ height: `${guideFrac * 100}%` }}>
          <Guide streams={streams} setStream={setSelectedStream} />
        </div>
      )}
    </div>
  )
}
