import { useCallback, useMemo, useRef, useState } from 'react'
import { ChevronsUp } from 'lucide-react'
import GuideTable from '@renderer/components/guide/GuideTable'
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
  initialStreamId?: number | null
  /** Forwarded to the guide when showing a channel list, so its row context
      menu offers "Remove from <list>". */
  channelList?: { id: string; name: string }
}

// Resizable split pane: inline video player on top, the table-style guide
// below, drag the divider (or arrow keys on it) to resize, collapsing to a
// grab bar past a threshold. StreamPlayer supplies its own scoped control
// bar (confined to its own box), so nothing here ever needs to float over
// the sidebar or the rest of the app — the two other layouts this used to
// branch between (a resizable-split grid guide, and an Apple-Music-style
// floating bar + video modal with a table guide) were both retired once this
// one covered what each did well: the table guide's styling, the split
// pane's inline player.
export default function PlayerGuideSplit({
  streams,
  initialStreamId,
  channelList
}: Props): React.JSX.Element {
  const containerRef = useRef<HTMLDivElement>(null)
  const [selectedStream, setSelectedStream] = useState<number | null>(initialStreamId ?? null)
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

    // Raw pointermove can fire far more often than the display refreshes
    // (especially on high-poll-rate mice); only the latest position matters,
    // so coalesce into at most one state update per animation frame.
    let latestClientY = e.clientY
    let rafId: number | null = null

    const applyFrame = (): void => {
      rafId = null
      const rect = containerRef.current?.getBoundingClientRect()
      if (!rect) return
      const raw = (rect.bottom - latestClientY) / rect.height
      if (raw < COLLAPSE_THRESHOLD) {
        setCollapsed(true)
      } else {
        setCollapsed(false)
        setGuideFrac(Math.min(GUIDE_MAX, Math.max(GUIDE_MIN, raw)))
      }
    }

    const onMove = (ev: PointerEvent): void => {
      latestClientY = ev.clientY
      if (rafId === null) {
        rafId = requestAnimationFrame(applyFrame)
      }
    }
    const onUp = (ev: PointerEvent): void => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      if (rafId !== null) {
        cancelAnimationFrame(rafId)
        rafId = null
      }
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

  // Keyboard equivalent of the drag gesture above (WAI-ARIA separator
  // pattern) — Up grows the guide, Down shrinks it and collapses past the
  // same threshold the pointer drag uses.
  const RESIZE_STEP = 0.02
  const onSeparatorKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      setCollapsed(false)
      setGuideFrac((frac) => Math.min(GUIDE_MAX, frac + RESIZE_STEP))
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      setGuideFrac((frac) => {
        const next = frac - RESIZE_STEP
        if (next < COLLAPSE_THRESHOLD) {
          setCollapsed(true)
          return frac
        }
        setCollapsed(false)
        return Math.max(GUIDE_MIN, next)
      })
    }
  }, [])

  // The guide stays mounted continuously here — only its wrapping
  // container's class/style change between the three layouts (full-height,
  // resizable split, collapsed). Branching into structurally different JSX
  // trees per state used to force React to unmount and rebuild the whole
  // guide on every player open/close.
  const showPlayer = selectedStream !== null
  const guideHidden = showPlayer && collapsed

  // Every drag frame re-renders this component; don't re-scan the stream
  // list each time. The full stream object rides into the player so its
  // control bar can show the channel icon and look up EPG data.
  const selectedStreamObj = useMemo(
    () => streams.find((s) => s.stream_id === selectedStream),
    [streams, selectedStream]
  )

  return (
    <div ref={containerRef} className="h-full flex flex-col overflow-hidden">
      {showPlayer && (
        <>
          <div className="flex-1 min-h-0">
            <StreamPlayer
              key={selectedStream}
              streamId={selectedStream}
              stream={selectedStreamObj}
              onClose={closePlayer}
            />
          </div>

          <div
            onPointerDown={startDrag}
            onKeyDown={onSeparatorKeyDown}
            role="separator"
            aria-orientation="horizontal"
            aria-label="Resize guide"
            aria-valuenow={collapsed ? 0 : Math.round(guideFrac * 100)}
            aria-valuemin={Math.round(GUIDE_MIN * 100)}
            aria-valuemax={Math.round(GUIDE_MAX * 100)}
            tabIndex={0}
            className="flex-shrink-0 h-2 flex items-center justify-center cursor-row-resize select-none touch-none bg-surface-container-high hover:bg-surface-container-highest transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          >
            <div className="w-10 h-1 rounded-full bg-on-surface-variant/40" />
          </div>
        </>
      )}

      {guideHidden && (
        <button
          onClick={restoreGuide}
          aria-label="Show guide"
          className="relative flex-shrink-0 h-14 select-none group cursor-pointer"
        >
          <div className="absolute inset-0 bg-gradient-to-b from-transparent to-surface-container-high" />
          <div className="relative h-full flex items-center justify-center gap-2 text-on-surface-variant group-hover:text-foreground transition-colors">
            <ChevronsUp className="size-5" />
            <span className="text-[13px] font-bold tracking-[0.05em] uppercase">Guide</span>
          </div>
        </button>
      )}

      <div
        className={guideHidden ? 'hidden' : showPlayer ? 'flex-shrink-0 min-h-0' : 'flex-1 min-h-0'}
        style={showPlayer && !collapsed ? { height: `${guideFrac * 100}%` } : undefined}
      >
        <GuideTable streams={streams} setStream={setSelectedStream} channelList={channelList} />
      </div>
    </div>
  )
}
