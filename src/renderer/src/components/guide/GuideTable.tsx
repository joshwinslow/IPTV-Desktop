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
import { ArrowDown, ArrowUp, History, Star } from 'lucide-react'
import { toggleFavoriteStream, useFavoriteStreamIds } from '@renderer/lib/favorites'
import {
  setGuideSortColumn,
  sortStreams,
  useGuideSortState,
  type GuideSortDirection,
  type GuideSortMode
} from '@renderer/lib/guideSort'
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
// Apple Music Songs-view proportions: a dense, plain table with one shared,
// synced timeline column instead of the classic grid's per-cell chips. No
// glass here by design — the table is meant to read as flat page content,
// not a floating surface (see CLAUDE.md's Liquid Glass section).

const FAV_COL_WIDTH = 32
const CATCHUP_COL_WIDTH = 36
const PX_PER_HALF_HOUR = 200
const ROW_HEIGHT = 44
const HEADER_HEIGHT = 40
// Below this container width the Catchup column is dropped so the timeline
// keeps a usable amount of room — a structural pixel threshold, not a
// Tailwind breakpoint (same exception CLAUDE.md carves out for the grid's
// ROW_HEIGHT/CHANNEL_COL_WIDTH).
const HIDE_CATCHUP_BELOW = 820
const OVERSCAN_ROWS = 8

// Name column is user-resizable (drag the header's right edge); width
// persists across sessions the same way other guide preferences do.
const NAME_COL_WIDTH_KEY = 'iptv-desktop-guide-table-name-width'
const DEFAULT_NAME_COL_WIDTH = 220
const MIN_NAME_COL_WIDTH = 120
const MAX_NAME_COL_WIDTH = 420

function loadNameColWidth(): number {
  const raw = Number(localStorage.getItem(NAME_COL_WIDTH_KEY))
  if (!Number.isFinite(raw) || raw <= 0) return DEFAULT_NAME_COL_WIDTH
  return Math.min(MAX_NAME_COL_WIDTH, Math.max(MIN_NAME_COL_WIDTH, raw))
}

// ─── Sortable header cell ──────────────────────────────────────────────────────

function HeaderCell({
  label,
  width,
  sortMode,
  activeSort
}: {
  label: string
  width: number
  sortMode?: GuideSortMode
  activeSort: { mode: GuideSortMode; direction: GuideSortDirection }
}): React.JSX.Element {
  const isActive = sortMode !== undefined && sortMode === activeSort.mode
  // The arrow icon is aria-hidden, so without this the current sort
  // direction is communicated visually only — screen reader users would
  // hear just "Name button" with no indication it's the active sort column.
  const ariaLabel = isActive
    ? `Sort by ${label}, currently ${activeSort.direction === 'asc' ? 'ascending' : 'descending'}`
    : `Sort by ${label}`
  return (
    <button
      type="button"
      disabled={sortMode === undefined}
      onClick={() => sortMode && setGuideSortColumn(sortMode)}
      aria-label={sortMode !== undefined ? ariaLabel : undefined}
      className={[
        'flex items-center gap-1 h-full flex-shrink-0 px-2 text-[11px] font-bold tracking-[0.05em] uppercase transition-colors',
        sortMode !== undefined ? 'cursor-pointer hover:text-foreground' : 'cursor-default',
        isActive ? 'text-foreground' : 'text-on-surface-variant'
      ].join(' ')}
      style={{ width }}
    >
      <span className="truncate">{label}</span>
      {isActive &&
        (activeSort.direction === 'asc' ? (
          <ArrowUp className="size-3 flex-shrink-0" aria-hidden="true" />
        ) : (
          <ArrowDown className="size-3 flex-shrink-0" aria-hidden="true" />
        ))}
    </button>
  )
}

// ─── Column resize handle ──────────────────────────────────────────────────────

// WAI-ARIA "window splitter" pattern — same shape as the guide/player split
// divider in PlayerGuideSplit.tsx (focusable separator, arrow keys resize,
// aria-valuenow/min/max report the current width). `onResize` drives the
// live width during a drag or keypress; `onCommit` fires once the gesture
// ends so the caller can persist without writing on every animation frame.
function ColumnResizeHandle({
  width,
  minWidth,
  maxWidth,
  onResize,
  onCommit
}: {
  width: number
  minWidth: number
  maxWidth: number
  onResize: (width: number) => void
  onCommit: (width: number) => void
}): React.JSX.Element {
  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault()
      // Otherwise this bubbles to the header cell's own onClick and fires a
      // sort right after the drag.
      e.stopPropagation()
      const startX = e.clientX
      const startWidth = width
      const target = e.currentTarget
      target.setPointerCapture(e.pointerId)
      document.body.style.cursor = 'col-resize'
      document.body.style.userSelect = 'none'

      // Coalesce to one resize per animation frame — same pattern as the
      // player/guide split divider in PlayerGuideSplit.tsx, so a high-poll-
      // rate mouse doesn't flood this with state updates.
      let latestClientX = startX
      let latestWidth = startWidth
      let rafId: number | null = null
      const applyFrame = (): void => {
        rafId = null
        latestWidth = Math.min(maxWidth, Math.max(minWidth, startWidth + (latestClientX - startX)))
        onResize(latestWidth)
      }
      const onMove = (ev: PointerEvent): void => {
        latestClientX = ev.clientX
        if (rafId === null) rafId = requestAnimationFrame(applyFrame)
      }
      const onUp = (ev: PointerEvent): void => {
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
        window.removeEventListener('pointercancel', onUp)
        if (rafId !== null) cancelAnimationFrame(rafId)
        if (target.hasPointerCapture(ev.pointerId)) target.releasePointerCapture(ev.pointerId)
        document.body.style.cursor = ''
        document.body.style.userSelect = ''
        onCommit(latestWidth)
      }
      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
      window.addEventListener('pointercancel', onUp)
    },
    [width, minWidth, maxWidth, onResize, onCommit]
  )

  const RESIZE_STEP = 12
  const onKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'ArrowLeft') {
        e.preventDefault()
        const next = Math.max(minWidth, width - RESIZE_STEP)
        onResize(next)
        onCommit(next)
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        const next = Math.min(maxWidth, width + RESIZE_STEP)
        onResize(next)
        onCommit(next)
      }
    },
    [width, minWidth, maxWidth, onResize, onCommit]
  )

  return (
    <div
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize Name column"
      aria-valuenow={Math.round(width)}
      aria-valuemin={minWidth}
      aria-valuemax={maxWidth}
      tabIndex={0}
      className="absolute inset-y-0 right-0 z-10 w-2 -mr-1 cursor-col-resize touch-none outline-none group focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
    >
      <div className="mx-auto h-full w-px bg-transparent group-hover:bg-primary/50 transition-colors" />
    </div>
  )
}

// ─── Timeline row ─────────────────────────────────────────────────────────────

interface TimelineRowProps {
  stream: Stream
  programs: ElectonicProgramGuide[]
  isLoading: boolean
  startTimestamp: number
  endTimestamp: number
  nowTs: number
  totalWidth: number
  setStream: Dispatch<SetStateAction<number | null>>
}

const TimelineRow = React.memo(function TimelineRow({
  stream,
  programs,
  isLoading,
  startTimestamp,
  endTimestamp,
  nowTs,
  totalWidth,
  setStream
}: TimelineRowProps) {
  if (isLoading) {
    return (
      <div
        className="flex items-center border-b border-outline-variant px-3"
        style={{ height: ROW_HEIGHT, width: totalWidth }}
      >
        <div className="h-2.5 w-40 rounded bg-muted animate-pulse" />
      </div>
    )
  }

  return (
    // Mouse-clickable only, deliberately not a keyboard/AT target: the left
    // row (favorite/name/catchup) already exposes the identical "play this
    // channel" action as a proper focusable button. Giving this block its
    // own tabIndex too would double every row's tab stops and, because it's
    // a structurally separate sticky column, put them in a broken order —
    // every row's left cell, then every row's timeline cell, rather than
    // interleaved per row.
    <div
      className="relative border-b border-outline-variant cursor-pointer hover:bg-surface-container-low"
      style={{ height: ROW_HEIGHT, width: totalWidth }}
      onClick={() => setStream(stream.stream_id)}
    >
      {programs.map((program) => {
        const left = ((program.start_timestamp - startTimestamp) / 1800) * PX_PER_HALF_HOUR
        const width = Math.max(
          ((Math.min(program.stop_timestamp, endTimestamp) - program.start_timestamp) / 1800) *
            PX_PER_HALF_HOUR,
          4
        )
        const isNow = program.start_timestamp <= nowTs && nowTs < program.stop_timestamp

        return (
          <div
            key={program.id}
            className={[
              'absolute inset-y-0 flex items-center px-2.5 overflow-hidden border-r border-outline-variant/40',
              isNow ? 'bg-primary/10' : ''
            ].join(' ')}
            style={{ left, width }}
            title={`${program.title}\n${buildShortDate(program.start_timestamp)} – ${buildShortDate(program.stop_timestamp)}${program.description ? '\n' + program.description : ''}`}
          >
            {/* Shift text right by however far the cell extends past the viewport's
                left edge (--epg-scroll-left is set by the table's scroll handler), so
                titles of already-started programs stay visible. */}
            <span
              style={{ paddingLeft: `max(0px, calc(var(--epg-scroll-left, 0px) - ${left}px))` }}
              className={[
                'text-[12.5px] truncate min-w-0',
                isNow ? 'font-semibold text-foreground' : 'text-on-surface-variant'
              ].join(' ')}
            >
              {program.title}
            </span>
          </div>
        )
      })}
    </div>
  )
}, arePropsEqual)

function arePropsEqual(prev: TimelineRowProps, next: TimelineRowProps): boolean {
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

// ─── Main table viewer ──────────────────────────────────────────────────────────

interface GuideTableProps {
  streams: Stream[]
  setStream: Dispatch<SetStateAction<number | null>>
  /** Set when this guide is showing a channel list — adds a direct
      "Remove from <list>" item to the row context menu. */
  channelList?: { id: string; name: string }
}

const GuideTable: React.FC<GuideTableProps> = ({ streams, setStream, channelList }) => {
  const gridRef = useRef<HTMLDivElement>(null)
  const favoriteIds = useFavoriteStreamIds()
  const channelLists = useChannelLists()
  const [newListEntry, setNewListEntry] = useState<ChannelListEntry | null>(null)

  const sortState = useGuideSortState()
  const sortedStreams = useMemo(
    () => sortStreams(streams, sortState, favoriteIds),
    [streams, sortState, favoriteIds]
  )

  const [nameColWidth, setNameColWidth] = useState(loadNameColWidth)
  const commitNameColWidth = useCallback((width: number) => {
    localStorage.setItem(NAME_COL_WIDTH_KEY, String(width))
  }, [])

  // Same "clear stale filter on stream-list change" rule as Guide.tsx — the
  // filter box is a module-level singleton (guideFilter.ts) shared by every
  // guide view, and only one of grid/table is ever mounted at a time.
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

  // ─── Row virtualization + responsive column collapse ──────────────────────
  const [rowWindow, setRowWindow] = useState({ start: 0, end: 0 })
  const [containerWidth, setContainerWidth] = useState(0)

  const updateMeasurements = useCallback(() => {
    const grid = gridRef.current
    if (!grid) return
    setContainerWidth(grid.clientWidth)
    const start = Math.max(0, Math.floor(grid.scrollTop / ROW_HEIGHT) - OVERSCAN_ROWS)
    const end = Math.min(
      filteredStreams.length,
      Math.ceil((grid.scrollTop + grid.clientHeight) / ROW_HEIGHT) + OVERSCAN_ROWS
    )
    setRowWindow((prev) => (prev.start === start && prev.end === end ? prev : { start, end }))
  }, [filteredStreams.length])

  useLayoutEffect(() => {
    updateMeasurements()
    const grid = gridRef.current
    if (!grid) return
    const observer = new ResizeObserver(updateMeasurements)
    observer.observe(grid)
    return () => observer.disconnect()
  }, [updateMeasurements])

  const handleScroll = useCallback(() => {
    if (!gridRef.current) return
    gridRef.current.style.setProperty('--epg-scroll-left', `${gridRef.current.scrollLeft}px`)
    updateMeasurements()
  }, [updateMeasurements])

  const jumpToNow = useCallback(() => {
    if (gridRef.current) {
      const offset = Math.round(((Date.now() / 1000 - startTimestamp) / 1800) * PX_PER_HALF_HOUR)
      gridRef.current.scrollLeft = Math.max(0, offset - 120)
    }
  }, [startTimestamp])

  useLayoutEffect(() => {
    jumpToNow()
  }, [jumpToNow])

  useEffect(() => registerJumpToNow(jumpToNow), [jumpToNow])

  const showCatchup = containerWidth === 0 || containerWidth >= HIDE_CATCHUP_BELOW
  const leftWidth = FAV_COL_WIDTH + nameColWidth + (showCatchup ? CATCHUP_COL_WIDTH : 0)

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
        {/* Single scroll container — the left column block and the timeline
          header are position:sticky inside it, so everything moves in one
          native scroll. Opaque (bg-background), unlike the grid: no
          backdrop-filter means no same-scroller-blur workaround is needed. */}
        <div ref={gridRef} className="h-full overflow-auto" onScroll={handleScroll}>
          <div style={{ width: leftWidth + totalWidth }}>
            {/* Header — sticky top; its left cells are additionally sticky
              left, forming a plain sticky corner (safe here since nothing in
              it needs backdrop-filter). */}
            <div
              className="sticky top-0 z-30 flex bg-background border-b border-outline-variant"
              style={{ height: HEADER_HEIGHT }}
            >
              <div
                className="sticky left-0 z-10 flex flex-shrink-0 bg-background"
                style={{ width: leftWidth }}
              >
                <button
                  type="button"
                  onClick={() => setGuideSortColumn('favorites')}
                  aria-label={
                    sortState.mode === 'favorites'
                      ? `Sort by favorites, currently ${sortState.direction === 'asc' ? 'ascending' : 'descending'}`
                      : 'Sort by favorites'
                  }
                  title="Sort by favorites"
                  className={[
                    'flex items-center justify-center h-full flex-shrink-0 transition-colors',
                    sortState.mode === 'favorites'
                      ? 'text-foreground'
                      : 'text-on-surface-variant hover:text-foreground'
                  ].join(' ')}
                  style={{ width: FAV_COL_WIDTH }}
                >
                  <Star className="size-3.5" aria-hidden="true" />
                </button>
                <div className="relative flex-shrink-0" style={{ width: nameColWidth }}>
                  <HeaderCell
                    label="Name"
                    width={nameColWidth}
                    sortMode="alphabetical"
                    activeSort={sortState}
                  />
                  <ColumnResizeHandle
                    width={nameColWidth}
                    minWidth={MIN_NAME_COL_WIDTH}
                    maxWidth={MAX_NAME_COL_WIDTH}
                    onResize={setNameColWidth}
                    onCommit={commitNameColWidth}
                  />
                </div>
                {showCatchup && (
                  <div
                    className="flex items-center justify-center h-full flex-shrink-0 text-on-surface-variant"
                    style={{ width: CATCHUP_COL_WIDTH }}
                    title="Catchup availability"
                  >
                    <History className="size-3.5" aria-hidden="true" />
                  </div>
                )}
              </div>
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
              {/* Left column block — sticky left while scrolling horizontally. */}
              <div
                className="sticky left-0 z-20 flex-shrink-0 bg-background border-r border-outline-variant"
                style={{ width: leftWidth, height: columnHeight }}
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
                        role="button"
                        tabIndex={0}
                        aria-haspopup="menu"
                        className="flex items-center border-b border-outline-variant cursor-pointer hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                        style={{ height: ROW_HEIGHT }}
                        onClick={() => setStream(stream.stream_id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            setStream(stream.stream_id)
                          }
                        }}
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            toggleFavoriteStream({
                              streamId: stream.stream_id,
                              streamName: stream.name,
                              streamIcon: stream.stream_icon,
                              categoryId: stream.category_id
                            })
                          }}
                          aria-label={favorited ? 'Remove from Favorites' : 'Add to Favorites'}
                          className="flex items-center justify-center h-full flex-shrink-0"
                          style={{ width: FAV_COL_WIDTH }}
                        >
                          <Star
                            className={
                              favorited
                                ? 'size-3.5 fill-yellow-400 text-yellow-400'
                                : 'size-3.5 text-on-surface-variant/40'
                            }
                            aria-hidden="true"
                          />
                        </button>
                        <div
                          className="flex items-center h-full flex-shrink-0 px-2 min-w-0"
                          style={{ width: nameColWidth }}
                          title={stream.name}
                        >
                          <span className="truncate text-[13px] font-medium text-foreground">
                            {stream.name}
                          </span>
                        </div>
                        {showCatchup && (
                          <div
                            className="flex items-center justify-center h-full flex-shrink-0"
                            style={{ width: CATCHUP_COL_WIDTH }}
                          >
                            {stream.tv_archive > 0 && (
                              <span
                                title={
                                  stream.tv_archive_duration
                                    ? `Catchup available (${stream.tv_archive_duration}d)`
                                    : 'Catchup available'
                                }
                              >
                                <History
                                  className="size-3.5 text-on-surface-variant"
                                  aria-hidden="true"
                                />
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </ChannelContextMenu>
                  )
                })}
              </div>

              {/* Timeline block */}
              <div className="relative" style={{ width: totalWidth, height: columnHeight }}>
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
                  <TimelineRow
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

// Memoized so resizing the split (PlayerGuideSplit re-rendering on every drag
// frame) doesn't re-render this large, unvirtualized table unless its own
// props actually change.
export default React.memo(GuideTable)
