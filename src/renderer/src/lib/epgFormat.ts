import type { ElectronicProgramGuide } from '@renderer/api/xtream-service'

export function formatHalfHour(date: Date): string {
  const h = date.getHours()
  const m = date.getMinutes()
  const period = h >= 12 ? 'PM' : 'AM'
  const display = h % 12 || 12
  return m === 0 ? `${display}:00 ${period}` : `${display}:30 ${period}`
}

export function hasLiveProgram(programs: ElectronicProgramGuide[], nowTs: number): boolean {
  return programs.some((p) => p.start_timestamp <= nowTs && nowTs < p.stop_timestamp)
}
