import React, { Dispatch, SetStateAction, useCallback, useEffect, useMemo, useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getBulkElectronicProgramGuide, type ElectonicProgramGuide, type Stream } from '@renderer/api/xtream-service'
import { buildShortDate } from '@renderer/lib/dateUtil'
import { Clock, Star } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from '@renderer/components/ui/context-menu'
import { toggleFavoriteStream, useFavoriteStreams } from '@renderer/lib/favorites'

// ─── Constants ────────────────────────────────────────────────────────────────

const CHANNEL_COL_WIDTH = 200
const PX_PER_HALF_HOUR = 200
const ROW_HEIGHT = 64
const TIME_HEADER_HEIGHT = 48
const MIN_HOURS = 6
const SCROLLBAR_THICKNESS = 10

// ─── Helpers ─────────────────────────────────────────────────────────────────

function formatHour(date: Date): string {
  const h = date.getHours()
  const m = date.getMinutes()
  const period = h >= 12 ? 'PM' : 'AM'
  const display = h % 12 || 12
  return m === 0 ? `${display}:00 ${period}` : `${display}:30 ${period}`
}

// ─── Program row ──────────────────────────────────────────────────────────────

interface ProgramRowProps {
  stream: Stream
  programs: ElectonicProgramGuide[]
  isLoading: boolean
  startTimestamp: number
  totalWidth: number
  setStream: Dispatch<SetStateAction<number | null>>
}

const ProgramRow = React.memo(function ProgramRow({
  stream,
  programs,
  isLoading,
  startTimestamp,
  totalWidth,
  setStream,
}: ProgramRowProps) {
  if (isLoading) {
    return (
      <div
        className="border-b border-outline-variant flex items-center gap-3 px-3 bg-background/50"
        style={{ height: ROW_HEIGHT, width: totalWidth }}
      >
        {[120, 200, 160, 240].map((w, i) => (
          <div key={i} className="h-8 rounded bg-muted animate-pulse flex-shrink-0" style={{ width: w }} />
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
        const width = Math.max(
          ((program.stop_timestamp - program.start_timestamp) / 1800) * PX_PER_HALF_HOUR,
          2,
        )
        const showDetails = width > 140
        const isNow = program.now_playing === 1

        return (
          <div
            key={program.id}
            className={[
              'absolute top-1.5 bottom-1.5 rounded px-3 py-1.5 border cursor-pointer overflow-hidden transition-colors',
              isNow
                ? 'bg-primary text-primary-foreground border-primary/50 shadow-sm'
                : 'bg-surface-container-lowest text-foreground border-outline-variant hover:bg-surface-container-high',
            ].join(' ')}
            style={{ left, width }}
            title={`${program.title}\n${buildShortDate(program.start_date)} – ${buildShortDate(program.end_date)}${program.description ? '\n' + program.description : ''}`}
            onClick={() => setStream(stream.stream_id)}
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
                    {buildShortDate(program.start_date)} – {buildShortDate(program.end_date)}
                  </div>
                </>
              )}
            </div>
            {isNow && (() => {
              const now = Date.now() / 1000
              const pct = Math.min(
                100,
                ((now - program.start_timestamp) / (program.stop_timestamp - program.start_timestamp)) * 100,
              )
              return (
                <div className="absolute bottom-0 left-0 right-0 h-[3px] bg-primary-foreground/20 rounded-b">
                  <div className="h-full bg-primary-foreground/60 rounded-b" style={{ width: `${pct}%` }} />
                </div>
              )
            })()}
          </div>
        )
      })}
    </div>
  )
})

// ─── Main EPG viewer ──────────────────────────────────────────────────────────

interface EPGViewerProps {
  streams: Stream[]
  setStream: Dispatch<SetStateAction<number | null>>
}

const EPGViewer: React.FC<EPGViewerProps> = ({ streams, setStream }) => {
  const gridRef = useRef<HTMLDivElement>(null)
  const hscrollRef = useRef<HTMLDivElement>(null)
  const vscrollRef = useRef<HTMLDivElement>(null)
  const favorites = useFavoriteStreams()

  const channelIds = useMemo(
    () => [...new Set(streams.map((s) => s.epg_channel_id).filter(Boolean))].sort(),
    [streams],
  )

  const { data: epgByChannel, isLoading: epgIsLoading, dataUpdatedAt } = useQuery({
    queryKey: ['epg', channelIds],
    queryFn: () => getBulkElectronicProgramGuide(channelIds),
    staleTime: Infinity,
  })

  const { startTimestamp, halfHourSlots, currentOffset, totalWidth } = useMemo(() => {
    const now = new Date()
    const startHour = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), 0, 0)
    const startTs = Math.floor(startHour.getTime() / 1000)

    let maxEndTs = startTs + MIN_HOURS * 3600
    for (const programs of Object.values(epgByChannel ?? {})) {
      for (const epg of programs) {
        if (epg.stop_timestamp > maxEndTs) maxEndTs = epg.stop_timestamp
      }
    }

    const totalHalfHours = Math.ceil((maxEndTs - startTs) / 1800)
    const slots: Date[] = []
    for (let i = 0; i < totalHalfHours; i++) {
      slots.push(new Date(startHour.getTime() + i * 30 * 60 * 1000))
    }

    const currentTs = Math.floor(Date.now() / 1000)
    const offset = Math.round(((currentTs - startTs) / 1800) * PX_PER_HALF_HOUR)

    return {
      startTimestamp: startTs,
      halfHourSlots: slots,
      currentOffset: offset,
      totalWidth: totalHalfHours * PX_PER_HALF_HOUR,
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataUpdatedAt])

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
  }, [])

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

  const jumpToNow = useCallback(() => {
    if (gridRef.current) {
      gridRef.current.scrollLeft = Math.max(0, currentOffset - 120)
    }
  }, [currentOffset])

  useEffect(() => {
    const timer = setTimeout(jumpToNow, 100)
    return () => clearTimeout(timer)
  }, [jumpToNow])

  return (
    <div className="flex flex-col h-full bg-background overflow-hidden">
      <div className="relative flex-1 min-h-0">
      {/* Single scroll container — channel column and timeline header are
          position:sticky inside it, so all panes move in one native scroll. */}
      <div
        ref={gridRef}
        className="h-full overflow-auto epg-scrollbar"
        onScroll={handleGridScroll}
      >
        <div style={{ width: CHANNEL_COL_WIDTH + totalWidth }}>

          {/* Timeline header — sticks to the top while scrolling vertically */}
          <div
            className="sticky top-0 z-30 flex bg-surface-container-high border-b border-outline-variant"
            style={{ height: TIME_HEADER_HEIGHT }}
          >
            {/* Corner cell — also sticks left while scrolling horizontally */}
            <div
              className="sticky left-0 z-10 flex-shrink-0 bg-surface-container-high border-r border-outline-variant flex items-center justify-between px-4"
              style={{ width: CHANNEL_COL_WIDTH }}
            >
              <span className="text-[11px] font-bold tracking-[0.05em] uppercase text-on-surface-variant">
                Channels
              </span>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    onClick={jumpToNow}
                    aria-label="Jump to Now"
                    className="flex items-center justify-center w-7 h-7 rounded text-on-surface-variant hover:bg-surface-container-highest hover:text-foreground transition-colors"
                  >
                    <Clock size={16} />
                  </button>
                </TooltipTrigger>
                <TooltipContent>Jump to Now</TooltipContent>
              </Tooltip>
            </div>
            <div className="flex h-full" style={{ width: totalWidth }}>
              {halfHourSlots.map((slot, idx) => (
                <div
                  key={idx}
                  className="flex-shrink-0 border-r border-outline-variant/40 flex items-center px-3"
                  style={{ width: PX_PER_HALF_HOUR }}
                >
                  <span className="text-[12px] font-medium text-foreground">{formatHour(slot)}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="flex">
            {/* Channel column — sticks to the left while scrolling horizontally */}
            <div
              className="sticky left-0 z-20 flex-shrink-0 bg-background border-r border-outline-variant"
              style={{ width: CHANNEL_COL_WIDTH }}
            >
              {streams.map((stream) => {
                const favorited = favorites.some((f) => f.streamId === stream.stream_id)
                return (
                  <ContextMenu key={stream.stream_id}>
                    <ContextMenuTrigger asChild>
                      <div
                        className="border-b border-outline-variant flex items-center gap-3 px-4 cursor-context-menu"
                        style={{ height: ROW_HEIGHT }}
                        title={stream.name}
                      >
                        {stream.stream_icon ? (
                          <img
                            src={stream.stream_icon}
                            alt=""
                            className="w-8 h-8 rounded object-contain flex-shrink-0 bg-muted"
                            onError={(e) => {
                              ;(e.currentTarget as HTMLImageElement).style.display = 'none'
                            }}
                          />
                        ) : (
                          <div className="w-8 h-8 rounded bg-muted flex items-center justify-center flex-shrink-0 text-[10px] font-bold text-muted-foreground uppercase">
                            {stream.name.slice(0, 3)}
                          </div>
                        )}
                        <span className="flex-1 min-w-0 text-[13px] font-medium line-clamp-2 text-foreground leading-tight">
                          {stream.name}
                        </span>
                        {favorited && (
                          <Star size={14} className="flex-shrink-0 fill-yellow-400 text-yellow-400" />
                        )}
                      </div>
                    </ContextMenuTrigger>
                    <ContextMenuContent>
                      <ContextMenuItem
                        onClick={() =>
                          toggleFavoriteStream({
                            streamId: stream.stream_id,
                            streamName: stream.name,
                            streamIcon: stream.stream_icon,
                            categoryId: stream.category_id,
                          })
                        }
                      >
                        <Star className={favorited ? 'fill-yellow-400 text-yellow-400' : ''} />
                        {favorited ? 'Remove from Favorites' : 'Add to Favorites'}
                      </ContextMenuItem>
                    </ContextMenuContent>
                  </ContextMenu>
                )
              })}
            </div>

            {/* Program grid */}
            <div className="relative" style={{ width: totalWidth }}>
              {/* Now-line */}
              <div
                className="absolute top-0 bottom-0 z-10 pointer-events-none"
                style={{ left: currentOffset, width: 2, background: 'var(--now-line)' }}
              >
                <div
                  className="absolute top-0 left-1/2 -translate-x-1/2 w-3 h-3 rounded-full border-2 border-background"
                  style={{ background: 'var(--now-line)' }}
                />
              </div>

              {streams.map((stream) => (
                <ProgramRow
                  key={stream.stream_id}
                  stream={stream}
                  programs={epgByChannel?.[stream.epg_channel_id] ?? []}
                  isLoading={epgIsLoading}
                  startTimestamp={startTimestamp}
                  totalWidth={totalWidth}
                  setStream={setStream}
                />
              ))}
            </div>
          </div>

        </div>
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
        <div style={{ width: 1, height: streams.length * ROW_HEIGHT - SCROLLBAR_THICKNESS }} />
      </div>
      </div>
    </div>
  )
}

// Memoized so resizing the split (PlayerGuideSplit re-rendering on every
// drag frame) doesn't re-render this large, unvirtualized grid unless its
// own props actually change.
export default React.memo(EPGViewer)
