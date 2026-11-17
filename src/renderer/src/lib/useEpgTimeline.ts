import { useEffect, useMemo, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import {
  getBulkElectronicProgramGuide,
  EPG_WINDOW_HOURS,
  type ElectronicProgramGuide,
  type Stream
} from '@renderer/api/xtream-service'
import { useActiveSource } from '@renderer/lib/sources'

const MIN_HOURS = 6

// The renderer asks main for `now .. now + EPG_WINDOW_HOURS`, so a guide left
// open would otherwise run out of programmes as that window slides past.
// Hourly keeps it full; each refetch is one IPC call answered from main's
// 12h cache, not a download.
const EPG_REFRESH_MS = 60 * 60 * 1000

// Stable empty array so channels without EPG data don't get a fresh `[]`
// each render, which would defeat a memoized row's shallow-equal check.
export const NO_PROGRAMS: ElectronicProgramGuide[] = []

export interface EpgTimeline {
  startTimestamp: number
  endTimestamp: number
  halfHourSlots: Date[]
  totalWidth: number
  programsByChannel: Record<string, ElectronicProgramGuide[]>
  isLoading: boolean
  /** Ticks once a minute so "now playing" highlights and the now-line stay live. */
  nowTs: number
}

// The guide's time window, now-line clock, and per-channel program set,
// derived from the cached bulk EPG query. Kept out of GuideTable so the
// windowing/tick logic stays separate from rendering.
export function useEpgTimeline(streams: Stream[], pxPerHalfHour: number): EpgTimeline {
  const activeSourceId = useActiveSource()?.id

  const channelIds = useMemo(
    () => [...new Set(streams.map((s) => s.epg_channel_id).filter(Boolean))].sort(),
    [streams]
  )

  const {
    data: epgByChannel,
    isLoading,
    dataUpdatedAt
  } = useQuery({
    queryKey: ['epg', activeSourceId, channelIds],
    queryFn: () => getBulkElectronicProgramGuide(channelIds),
    staleTime: EPG_REFRESH_MS,
    refetchInterval: EPG_REFRESH_MS,
    // Unfavoriting / removing a channel narrows channelIds, which is a new
    // query key. Keep showing the previous guide while the subset refetches
    // (fast — main caches 12h) instead of flashing every row's skeleton.
    placeholderData: keepPreviousData,
    // Outlive the default 5-minute collection so leaving the guide and coming
    // back doesn't redo the IPC transfer + mapping (main caches for 12h).
    gcTime: 60 * 60 * 1000
  })

  // The EPG query refetches only hourly, so any time-derived value computed
  // from it would freeze between fetches. A shared clock ticking
  // once a minute keeps the now-line, "now playing" highlights, and the
  // timeline's hour boundary moving; a minute of drift is invisible at
  // ~6.7px per minute.
  const [nowTs, setNowTs] = useState(() => Math.floor(Date.now() / 1000))
  useEffect(() => {
    const timer = setInterval(() => setNowTs(Math.floor(Date.now() / 1000)), 60_000)
    return () => clearInterval(timer)
  }, [])

  // Top of the current local hour, recomputed every tick from nowTs above
  // but only actually changing once an hour — a stable dependency for the
  // timeline memo below. Depending on nowTs directly there would rebuild the
  // whole grid on every 60s tick instead of once an hour.
  const nowHourTs = useMemo(() => {
    const d = new Date(nowTs * 1000)
    return Math.floor(
      new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), 0, 0).getTime() / 1000
    )
  }, [nowTs])

  const { startTimestamp, endTimestamp, halfHourSlots, totalWidth, programsByChannel } =
    useMemo(() => {
      const startTs = nowHourTs
      const startHour = new Date(startTs * 1000)

      // Timeline runs to the latest known stop time, but never past the
      // display window — multi-day guide data would otherwise stretch the
      // grid to tens of thousands of pixels of unreachable cells.
      let maxEndTs = startTs + MIN_HOURS * 3600
      const capTs = startTs + EPG_WINDOW_HOURS * 3600
      for (const programs of Object.values(epgByChannel ?? {})) {
        for (const epg of programs) {
          if (epg.stop_timestamp > maxEndTs) maxEndTs = epg.stop_timestamp
        }
      }
      if (maxEndTs > capTs) maxEndTs = capTs

      const totalHalfHours = Math.ceil((maxEndTs - startTs) / 1800)
      const endTs = startTs + totalHalfHours * 1800
      const slots: Date[] = []
      for (let i = 0; i < totalHalfHours; i++) {
        slots.push(new Date(startHour.getTime() + i * 30 * 60 * 1000))
      }

      // Keep only programmes overlapping the timeline. The main process
      // already windows the payload, but a cached query fetched hours ago can
      // still hold programmes that have since ended — those would render as
      // off-canvas DOM at negative offsets. Built here (not per render) so
      // the arrays stay reference-stable for memoized rows.
      const byChannel: Record<string, ElectronicProgramGuide[]> = {}
      for (const [channelId, programs] of Object.entries(epgByChannel ?? {})) {
        const visible = programs.filter(
          (p) => p.stop_timestamp > startTs && p.start_timestamp < endTs
        )
        if (visible.length) byChannel[channelId] = visible
      }

      return {
        startTimestamp: startTs,
        endTimestamp: endTs,
        halfHourSlots: slots,
        totalWidth: totalHalfHours * pxPerHalfHour,
        programsByChannel: byChannel
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [dataUpdatedAt, nowHourTs, pxPerHalfHour])

  return {
    startTimestamp,
    endTimestamp,
    halfHourSlots,
    totalWidth,
    programsByChannel,
    isLoading,
    nowTs
  }
}
