import React, {
  Dispatch,
  SetStateAction,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import type { ElectonicProgramGuide, Stream } from '@renderer/api/xtream-service'
import { buildShortDate } from '@renderer/lib/dateUtil'
import { formatHalfHour, hasLiveProgram } from '@renderer/lib/epgFormat'
import { NO_PROGRAMS, useEpgTimeline } from '@renderer/lib/useEpgTimeline'
import { Star } from 'lucide-react'
import { useFavoriteStreamIds } from '@renderer/lib/favorites'
import { sortStreams, useGuideSortState } from '@renderer/lib/guideSort'
import { registerJumpToNow } from '@renderer/lib/guideJumpToNow'
import { setGuideFilterText, useGuideFilterText } from '@renderer/lib/guideFilter'
import {
  createChannelList,
  toggleChannelInList,
  useChannelLists,
  type ChannelListEntry
} from '@renderer/lib/channelLists'
import ChannelContextMenu from '@renderer/components/guide/ChannelContextMenu'
import ChannelListNameDialog from '@renderer/components/ChannelListNameDialog'

// ─── Constants ────────────────────────────────────────────────────────────────

const CHANNEL_COL_WIDTH = 200
const PX_PER_HALF_HOUR = 200
const ROW_HEIGHT = 64
const TIME_HEADER_HEIGHT = 48
const SCROLLBAR_THICKNESS = 10
// Rows rendered beyond the visible viewport on each side, so fast wheel
// scrolling doesn't outrun the virtualization window.
const OVERSCAN_ROWS = 5

// ─── Program row ──────────────────────────────────────────────────────────────

interface ProgramRowProps {
  stream: Stream
  programs: ElectonicProgramGuide[]
  isLoading: boolean
  startTimestamp: number
  endTimestamp: number
  // Ticks once a minute in EPGViewer so the "now playing" highlight and
  // progress bar stay live despite the EPG query being cached indefinitely.
  nowTs: number
  totalWidth: number
  setStream: Dispatch<SetStateAction<number | null>>
}

const ProgramRow = React.memo(function ProgramRow({
  stream,
  programs,
  isLoading,
  startTimestamp,
  endTimestamp,
  nowTs,
  totalWidth,
  setStream
}: ProgramRowProps) {
  if (isLoading) {
    return (
      <div
        className="border-b border-outline-variant flex items-center gap-3 px-3 bg-background/50"
        style={{ height: ROW_HEIGHT, width: totalWidth }}
      >
        {[120, 200, 160, 240].map((w, i) => (
          <div
            key={i}
            className="h-8 rounded bg-muted animate-pulse flex-shrink-0"
            style={{ width: w }}
          />
        ))}
      </div>
    )
  }

  return (
    <div
      className="relative border-b border-outline-variant"
      style={{ height: ROW_HEIGHT, width: totalWidth }}
    >
      {programs.map((program) => {
        const left = ((program.start_timestamp - startTimestamp) / 1800) * PX_PER_HALF_HOUR
        // Clamp the right edge to the timeline: a long program starting near
        // the end of the window would otherwise widen the scrollable area.
        // Floor is 8px, not the visually-exact 1-2px a very short program would
        // compute to — narrower than that and the cell stops being a reliable
        // click/tap target.
        const width = Math.max(
          ((Math.min(program.stop_timestamp, endTimestamp) - program.start_timestamp) / 1800) *
            PX_PER_HALF_HOUR,
          8
        )
        const showDetails = width > 140
        const isNow = program.start_timestamp <= nowTs && nowTs < program.stop_timestamp

        return (
          <div
            key={program.id}
            role="button"
            tabIndex={0}
            className={[
              'absolute top-1.5 bottom-1.5 rounded-[10px] px-3 py-1.5 border cursor-pointer overflow-hidden transition-colors',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              isNow
                ? 'bg-primary/90 text-primary-foreground border-white/25 shadow-[inset_0_1px_0_0_var(--glass-highlight)]'
                : 'bg-surface-container-lowest text-foreground border-outline-variant hover:bg-surface-container-high'
            ].join(' ')}
            style={{ left, width }}
            title={`${program.title}\n${buildShortDate(program.start_timestamp)} – ${buildShortDate(program.stop_timestamp)}${program.description ? '\n' + program.description : ''}`}
            aria-label={program.title}
            onClick={() => setStream(stream.stream_id)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                setStream(stream.stream_id)
              }
            }}
          >
            {/* Shift text right by however far the cell extends past the viewport's
                left edge (--epg-scroll-left is set by the grid's scroll handler), so
                titles of already-started programs stay visible. */}
            <div style={{ paddingLeft: `max(0px, calc(var(--epg-scroll-left, 0px) - ${left}px))` }}>
              <div className="font-semibold text-[13px] truncate leading-5">{program.title}</div>
              {showDetails && (
                <>
                  <div className="text-[12px] opacity-70 truncate mt-0.5">
                    {program.description || 'No description'}
                  </div>
                  <div className="text-[11px] opacity-60 mt-0.5 truncate">
                    {buildShortDate(program.start_timestamp)} –{' '}
                    {buildShortDate(program.stop_timestamp)}
                  </div>
                </>
              )}
            </div>
            {isNow &&
              (() => {
                const pct = Math.min(
                  100,
                  ((nowTs - program.start_timestamp) /
                    (program.stop_timestamp - program.start_timestamp)) *
                    100
                )
                return (
                  <div className="absolute bottom-0 left-0 right-0 h-[3px] bg-primary-foreground/20 rounded-b">
                    <div
                      className="h-full bg-primary-foreground/60 rounded-b"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                )
              })()}
          </div>
        )
      })}
    </div>
  )
}, arePropsEqual)

// nowTs ticks every minute so the now-line / "now playing" highlight stay
// live, but a plain shallow-equal memo would re-render every mounted row on
// every tick even though only the row(s) with a currently-airing program
// have anything on screen that depends on it. Custom comparator: fall back
// to the default shallow check for every other prop, and only treat a
// changed nowTs as a real prop change for a row that had (or now has) a live
// program.
function arePropsEqual(prev: ProgramRowProps, next: ProgramRowProps): boolean {
  if (
    prev.stream !== next.stream ||
    prev.programs !== next.programs ||
    prev.isLoading !== next.isLoading ||
    prev.startTimestamp !== next.startTimestamp ||
    prev.endTimestamp !== next.endTimestamp ||
    prev.totalWidth !== next.totalWidth ||
    prev.setStream !== next.setStream
  ) {
    return false
  }
  if (prev.nowTs === next.nowTs) return true
  return !hasLiveProgram(next.programs, prev.nowTs) && !hasLiveProgram(next.programs, next.nowTs)
}

// ─── Main EPG viewer ──────────────────────────────────────────────────────────

interface EPGViewerProps {
  streams: Stream[]
  setStream: Dispatch<SetStateAction<number | null>>
  /** Set when this guide is showing a channel list — adds a direct
      "Remove from <list>" item to the row context menu. */
  channelList?: { id: string; name: string }
}

const EPGViewer: React.FC<EPGViewerProps> = ({ streams, setStream, channelList }) => {
  const gridRef = useRef<HTMLDivElement>(null)
  const hscrollRef = useRef<HTMLDivElement>(null)
  const vscrollRef = useRef<HTMLDivElement>(null)
  const favoriteIds = useFavoriteStreamIds()
  const channelLists = useChannelLists()
  // Channel awaiting a name for a new list; the dialog is open while set.
  const [newListEntry, setNewListEntry] = useState<ChannelListEntry | null>(null)

  const sortState = useGuideSortState()
  const sortedStreams = useMemo(
    () => sortStreams(streams, sortState, favoriteIds),
    [streams, sortState, favoriteIds]
  )

  // Clears any filter left over from a previously viewed channel list —
  // EpgOptions' filter box is a module-level singleton (see guideFilter.ts)
  // shared across every Guide instance, so switching category/list/favorites
  // without unmounting (e.g. category A -> category B) would otherwise leave
  // a stale filter silently hiding channels here.
  useEffect(() => {
    setGuideFilterText('')
  }, [streams])

  const filterText = useGuideFilterText()

  const {
    startTimestamp,
    endTimestamp,
    halfHourSlots,
    totalWidth,
    programsByChannel,
    isLoading: epgIsLoading,
    nowTs
  } = useEpgTimeline(streams, PX_PER_HALF_HOUR)

  // Filters against data the guide already holds in memory (channel names,
  // already-fetched program titles) — no fetch, so this is instant on every
  // keystroke. Matches either the channel name or any of its currently loaded
  // programs' titles, so "search what's on" and "search channels" are one box.
  const trimmedFilter = filterText.trim().toLowerCase()
  const filteredStreams = useMemo(() => {
    if (!trimmedFilter) return sortedStreams
    return sortedStreams.filter((stream) => {
      if (stream.name.toLowerCase().includes(trimmedFilter)) return true
      const programs = programsByChannel[stream.epg_channel_id]
      return programs?.some((p) => p.title.toLowerCase().includes(trimmedFilter)) ?? false
    })
  }, [sortedStreams, trimmedFilter, programsByChannel])

  const currentOffset = Math.round(((nowTs - startTimestamp) / 1800) * PX_PER_HALF_HOUR)

  // ─── Row virtualization ────────────────────────────────────────────────────
  // Rows are fixed-height, so the visible index range falls straight out of
  // scrollTop arithmetic — only those channel cells and program rows are
  // mounted, with a spacer standing in for everything above.
  const [rowWindow, setRowWindow] = useState({ start: 0, end: 0 })

  const updateRowWindow = useCallback(() => {
    const grid = gridRef.current
    if (!grid) return
    const start = Math.max(0, Math.floor(grid.scrollTop / ROW_HEIGHT) - OVERSCAN_ROWS)
    const end = Math.min(
      filteredStreams.length,
      Math.ceil((grid.scrollTop + grid.clientHeight) / ROW_HEIGHT) + OVERSCAN_ROWS
    )
    setRowWindow((prev) => (prev.start === start && prev.end === end ? prev : { start, end }))
  }, [filteredStreams.length])

  // Layout effect so the first window is computed before paint (no blank
  // flash), and a ResizeObserver so dragging the player/guide split or
  // resizing the window widens the range as needed.
  useLayoutEffect(() => {
    updateRowWindow()
    const grid = gridRef.current
    if (!grid) return
    const observer = new ResizeObserver(updateRowWindow)
    observer.observe(grid)
    return () => observer.disconnect()
  }, [updateRowWindow])

  // Drives the sticky program-title offset in ProgramRow without re-rendering rows,
  // and keeps the proxy scrollbars' thumbs in step. Header/channel-column
  // positioning is handled natively by position:sticky. (Assigning an unchanged
  // scroll offset fires no scroll event, so the two-way sync can't loop.)
  const handleGridScroll = useCallback(() => {
    if (!gridRef.current) return
    const { scrollLeft, scrollTop } = gridRef.current
    if (hscrollRef.current) hscrollRef.current.scrollLeft = scrollLeft
    if (vscrollRef.current) vscrollRef.current.scrollTop = scrollTop
    gridRef.current.style.setProperty('--epg-scroll-left', `${scrollLeft}px`)
    updateRowWindow()
  }, [updateRowWindow])

  const handleHProxyScroll = useCallback(() => {
    if (gridRef.current && hscrollRef.current) {
      gridRef.current.scrollLeft = hscrollRef.current.scrollLeft
    }
  }, [])

  const handleVProxyScroll = useCallback(() => {
    if (gridRef.current && vscrollRef.current) {
      gridRef.current.scrollTop = vscrollRef.current.scrollTop
    }
  }, [])

  // Reads the clock itself rather than depending on the ticking nowTs —
  // otherwise the mount effect below would re-fire and yank the scroll
  // position back to now every minute.
  const jumpToNow = useCallback(() => {
    if (gridRef.current) {
      const offset = Math.round(((Date.now() / 1000 - startTimestamp) / 1800) * PX_PER_HALF_HOUR)
      gridRef.current.scrollLeft = Math.max(0, offset - 120)
    }
  }, [startTimestamp])

  // Layout effect (not a plain effect) so this runs before the browser paints —
  // otherwise the grid flashes at scrollLeft 0 for a frame and then visibly
  // jumps to the real "now" position.
  useLayoutEffect(() => {
    jumpToNow()
  }, [jumpToNow])

  // Lets the floating EpgOptions pill in the breadcrumb row (outside this
  // component's tree) trigger the same scroll.
  useEffect(() => registerJumpToNow(jumpToNow), [jumpToNow])

  const visibleStreams = filteredStreams.slice(rowWindow.start, rowWindow.end)
  const topSpacerHeight = rowWindow.start * ROW_HEIGHT
  const columnHeight = filteredStreams.length * ROW_HEIGHT

  if (trimmedFilter && filteredStreams.length === 0) {
    return (
      <div className="flex items-center justify-center h-full p-12">
        <p className="text-[14px] text-on-surface-variant text-center max-w-sm">
          No channels or programs match “{filterText.trim()}”.
        </p>
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="relative flex-1 min-h-0">
        {/* Single scroll container — channel column and timeline header are
          position:sticky inside it, so all panes move in one native scroll. */}
        <div
          ref={gridRef}
          className="h-full overflow-auto epg-scrollbar"
          onScroll={handleGridScroll}
        >
          <div style={{ width: CHANNEL_COL_WIDTH + totalWidth }}>
            {/* Timeline header — sticks to the top while scrolling vertically.
              glass-chrome-tint (not glass-chrome): its own backdrop-filter
              can't blur this scroller's own content in Chromium (see the
              .glass-blur underlay below), so it would only cost a pointless
              blur pass. */}
            <div
              className="sticky top-0 z-30 flex glass-chrome-tint glass-highlight-top border-b border-outline-variant"
              style={{ height: TIME_HEADER_HEIGHT }}
            >
              {/* Spacer keeping the slot row aligned with the program grid —
                the visible corner cell is an overlay outside the scroller
                (below) so its backdrop blur can frost labels sliding under. */}
              <div className="flex-shrink-0" style={{ width: CHANNEL_COL_WIDTH }} />
              <div className="flex h-full" style={{ width: totalWidth }}>
                {halfHourSlots.map((slot, idx) => (
                  <div
                    key={idx}
                    className="flex-shrink-0 border-r border-outline-variant/40 flex items-center px-3"
                    style={{ width: PX_PER_HALF_HOUR }}
                  >
                    <span className="text-[12px] font-medium text-foreground">
                      {formatHalfHour(slot)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex">
              {/* Channel column — sticks to the left while scrolling horizontally.
                Explicit height keeps the scroll extent constant while only the
                windowed rows are mounted. glass-chrome-tint (not glass-chrome)
                for the same in-scroller-blur-is-inert reason as the header
                above — and this pane can run to tens of thousands of px tall,
                so a live blur here is pure waste. */}
              <div
                className="sticky left-0 z-20 flex-shrink-0 glass-chrome-tint border-r border-outline-variant"
                style={{ width: CHANNEL_COL_WIDTH, height: columnHeight }}
              >
                {topSpacerHeight > 0 && <div style={{ height: topSpacerHeight }} />}
                {visibleStreams.map((stream) => {
                  const favorited = favoriteIds.has(stream.stream_id)
                  return (
                    <ChannelContextMenu
                      key={stream.stream_id}
                      stream={stream}
                      favorited={favorited}
                      channelLists={channelLists}
                      channelList={channelList}
                      onRequestNewList={setNewListEntry}
                    >
                      <div
                        tabIndex={0}
                        aria-haspopup="menu"
                        className="border-b border-outline-variant flex items-center gap-3 px-4 cursor-context-menu focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                        style={{ height: ROW_HEIGHT }}
                        title={stream.name}
                      >
                        {stream.stream_icon ? (
                          <img
                            src={stream.stream_icon}
                            alt=""
                            className="w-8 h-8 rounded-lg object-contain flex-shrink-0 bg-muted"
                            onError={(e) => {
                              ;(e.currentTarget as HTMLImageElement).style.display = 'none'
                            }}
                          />
                        ) : (
                          <div className="w-8 h-8 rounded-lg bg-muted flex items-center justify-center flex-shrink-0 text-[10px] font-bold text-muted-foreground uppercase">
                            {stream.name.slice(0, 3)}
                          </div>
                        )}
                        <span className="flex-1 min-w-0 text-[13px] font-medium line-clamp-2 text-foreground leading-tight">
                          {stream.name}
                        </span>
                        {favorited && (
                          <>
                            <Star
                              size={14}
                              aria-hidden="true"
                              className="flex-shrink-0 fill-yellow-400 text-yellow-400"
                            />
                            <span className="sr-only">Favorited</span>
                          </>
                        )}
                      </div>
                    </ChannelContextMenu>
                  )
                })}
              </div>

              {/* Program grid */}
              <div className="relative" style={{ width: totalWidth, height: columnHeight }}>
                {/* Now-line */}
                <div
                  className="absolute top-0 bottom-0 z-10 pointer-events-none"
                  style={{
                    left: currentOffset,
                    width: 2,
                    background: 'var(--now-line)',
                    boxShadow: '0 0 12px color-mix(in srgb, var(--now-line) 55%, transparent)'
                  }}
                >
                  <div
                    className="absolute top-0 left-1/2 -translate-x-1/2 w-3 h-3 rounded-full border-2 border-background"
                    style={{ background: 'var(--now-line)' }}
                  />
                </div>

                {topSpacerHeight > 0 && <div style={{ height: topSpacerHeight }} />}
                {visibleStreams.map((stream) => (
                  <ProgramRow
                    key={stream.stream_id}
                    stream={stream}
                    programs={programsByChannel[stream.epg_channel_id] ?? NO_PROGRAMS}
                    isLoading={epgIsLoading}
                    startTimestamp={startTimestamp}
                    endTimestamp={endTimestamp}
                    nowTs={nowTs}
                    totalWidth={totalWidth}
                    setStream={setStream}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Blur-only glass underlays for the sticky panes. backdrop-filter on
          elements inside a scroll container never blurs that scroller's own
          scrolled content in Chromium — the panes' .glass-chrome blur only
          frosts what's behind the whole grid. These strips sit outside the
          scroller at the panes' fixed on-screen positions, above the grid
          content (chips z-auto, now-line z-10) but below the panes' tint
          (column z-20, header z-30), and supply the frosting. */}
        <div
          className="absolute top-0 left-0 right-0 z-[25] pointer-events-none glass-blur"
          style={{ height: TIME_HEADER_HEIGHT }}
        />
        <div
          className="absolute left-0 bottom-0 z-[15] pointer-events-none glass-blur"
          style={{ top: TIME_HEADER_HEIGHT, width: CHANNEL_COL_WIDTH }}
        />

        {/* Corner cell — outside the scroller (it's pinned to the container's
          top-left anyway) so its backdrop blur actually frosts the time labels
          sliding beneath it; nested inside the header that blur is inert, and
          the labels ghosted through the tint. pointer-events-none lets wheel
          events fall through to the grid. */}
        <div
          className="absolute top-0 left-0 z-[35] pointer-events-none glass-chrome border-r border-b border-outline-variant flex items-center px-4"
          style={{ width: CHANNEL_COL_WIDTH, height: TIME_HEADER_HEIGHT }}
        >
          <span className="text-[11px] font-bold tracking-[0.05em] uppercase text-on-surface-variant">
            Channels
          </span>
        </div>

        {/* Proxy scrollbars — overlay the grid's bottom/right edges starting after
          the sticky channel column / timeline header, so the bars visually belong
          to the program area. Two-way synced with the grid's scroll offsets; each
          spacer is the grid's scrollable extent minus the proxy's inset, so both
          scroll ranges match exactly and offsets copy 1:1. */}
        <div
          ref={hscrollRef}
          onScroll={handleHProxyScroll}
          className="absolute bottom-0 z-30 overflow-x-auto overflow-y-hidden epg-hscroll"
          style={{ left: CHANNEL_COL_WIDTH, right: SCROLLBAR_THICKNESS }}
        >
          <div style={{ width: totalWidth - SCROLLBAR_THICKNESS, height: 1 }} />
        </div>
        <div
          ref={vscrollRef}
          onScroll={handleVProxyScroll}
          className="absolute right-0 z-30 overflow-y-auto overflow-x-hidden epg-vscroll"
          style={{ top: TIME_HEADER_HEIGHT, bottom: SCROLLBAR_THICKNESS }}
        >
          <div
            style={{ width: 1, height: filteredStreams.length * ROW_HEIGHT - SCROLLBAR_THICKNESS }}
          />
        </div>
      </div>

      <ChannelListNameDialog
        open={newListEntry !== null}
        onOpenChange={(open) => {
          if (!open) setNewListEntry(null)
        }}
        title="New Channel List"
        submitLabel="Create"
        onSubmit={(name) => {
          const list = createChannelList(name)
          if (newListEntry) toggleChannelInList(list.id, newListEntry)
        }}
      />
    </div>
  )
}

// Memoized so resizing the split (PlayerGuideSplit re-rendering on every
// drag frame) doesn't re-render this large, unvirtualized grid unless its
// own props actually change.
export default React.memo(EPGViewer)
