// Lets EpgOptions (rendered in the breadcrumb row, outside the Guide's own
// DOM tree) trigger GuideTable's jump-to-now scroll without prop-drilling a
// ref through PlayerGuideSplit and three separate route files. Only one Guide
// is ever mounted at a time, so a single module-level slot is enough.
let handler: (() => void) | null = null

export function registerJumpToNow(fn: () => void): () => void {
  handler = fn
  return () => {
    if (handler === fn) handler = null
  }
}

export function jumpToNow(): void {
  handler?.()
}
