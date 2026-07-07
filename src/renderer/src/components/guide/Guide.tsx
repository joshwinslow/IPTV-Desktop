import React, { Dispatch, SetStateAction, useCallback, useEffect, useMemo, useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getBulkElectronicProgramGuide, type ElectonicProgramGuide, type Stream } from '@renderer/api/xtream-service'
import { buildShortDate } from '@renderer/lib/dateUtil'
import BreadCrumbs from '@renderer/components/BreadCrumbs'
import { Clock } from 'lucide-react'

// ─── Constants ────────────────────────────────────────────────────────────────

const CHANNEL_COL_WIDTH = 200
const PX_PER_HALF_HOUR = 200
const ROW_HEIGHT = 64
const TIME_HEADER_HEIGHT = 48
const MIN_HOURS = 6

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
  categoryName?: string
  setStream: Dispatch<SetStateAction<number | null>>
}

const EPGViewer: React.FC<EPGViewerProps> = ({ streams, categoryName, setStream }) => {
  const gridRef = useRef<HTMLDivElement>(null)
  const timelineRef = useRef<HTMLDivElement>(null)
  const channelColRef = useRef<HTMLDivElement>(null)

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

  // Sync timeline header + channel column from the main grid scroll
  const handleGridScroll = useCallback(() => {
    if (!gridRef.current) return
    const { scrollLeft, scrollTop } = gridRef.current
    if (timelineRef.current) {
      timelineRef.current.scrollLeft = scrollLeft
    }
    if (channelColRef.current) {
      channelColRef.current.scrollTop = scrollTop
    }
    // Drives the sticky program-title offset in ProgramRow without re-rendering rows
    gridRef.current.style.setProperty('--epg-scroll-left', `${scrollLeft}px`)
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
      {/* Sub-header */}
      <div className="px-8 py-3 flex items-center justify-between bg-surface-bright border-b border-outline-variant flex-shrink-0">
        <BreadCrumbs
          crumbs={[
            { label: 'Home', to: '/' },
            { label: 'Live TV', to: '/categories' },
            { label: categoryName ?? 'Channel Guide' },
          ]}
        />
        <button
          onClick={jumpToNow}
          className="flex items-center gap-2 px-4 py-1.5 bg-primary text-primary-foreground rounded text-[14px] font-medium hover:opacity-90 transition-opacity"
        >
          <Clock size={16} />
          Jump to Now
        </button>
      </div>

      <div className="flex flex-1 min-h-0 overflow-hidden">

        {/* Channel column — fixed left, outside both scroll containers */}
        <div
          className="flex flex-col flex-shrink-0 border-r border-outline-variant z-20"
          style={{ width: CHANNEL_COL_WIDTH }}
        >
          {/* Corner cell */}
          <div
            className="flex-shrink-0 bg-surface-container-high border-b border-outline-variant flex items-center px-4"
            style={{ height: TIME_HEADER_HEIGHT }}
          >
            <span className="text-[11px] font-bold tracking-[0.05em] uppercase text-on-surface-variant">
              Channels
            </span>
          </div>
          {/* Channel names — scrollTop driven by gridRef */}
          <div ref={channelColRef} className="flex-1 overflow-hidden bg-background">
            {streams.map((stream) => (
              <div
                key={stream.stream_id}
                className="border-b border-outline-variant flex items-center gap-3 px-4"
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
                <span className="text-[13px] font-medium line-clamp-2 text-foreground leading-tight">
                  {stream.name}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Right side: stacked timeline header + program grid */}
        <div className="flex flex-col flex-1 min-w-0 overflow-hidden">

          {/* Timeline header — own scroll container, scrollLeft driven by gridRef */}
          <div
            className="flex-shrink-0 overflow-hidden border-b border-outline-variant bg-surface-container-high"
            style={{ height: TIME_HEADER_HEIGHT }}
          >
            <div
              ref={timelineRef}
              className="overflow-x-auto overflow-y-hidden h-full"
              style={{ scrollbarWidth: 'none' }}
            >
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
          </div>

          {/* Program grid — the single source of scroll truth */}
          <div
            ref={gridRef}
            className="flex-1 overflow-auto epg-scrollbar"
            onScroll={handleGridScroll}
          >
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
    </div>
  )
}

export default EPGViewer
