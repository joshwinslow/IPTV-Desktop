import { useSyncExternalStore } from 'react'

// Lets EpgOptions (rendered in the breadcrumb row, outside the Guide's own
// DOM tree) filter the channel list rendered by GuideTable below it — same
// module-singleton pattern as guideJumpToNow.ts, since only one Guide is ever
// mounted at a time. Session-only (not persisted): GuideTable.tsx resets this
// to '' whenever its `streams` prop changes, so switching category/list/
// favorites never leaves a stale filter silently hiding channels.
let filterText = ''
const listeners = new Set<() => void>()

export function getGuideFilterText(): string {
  return filterText
}

export function setGuideFilterText(next: string): void {
  if (next === filterText) return
  filterText = next
  listeners.forEach((listener) => listener())
}

function subscribe(onStoreChange: () => void): () => void {
  listeners.add(onStoreChange)
  return () => listeners.delete(onStoreChange)
}

export function useGuideFilterText(): string {
  return useSyncExternalStore(subscribe, getGuideFilterText)
}
