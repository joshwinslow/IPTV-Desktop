import type { RouterHistory } from '@tanstack/react-router'

// Remembers the href of each history entry by its TanStack index, so a
// breadcrumb can tell whether its target is the page the user just came from.
// When it is, the crumb goes back instead of pushing: a push is a new entry,
// which the router's scroll restoration starts at the top, while going back
// returns to the scroll position the user left (BreadCrumbs.tsx).
//
// Only entries visited since launch are known; anything else falls back to a
// normal push, which is always correct, just without the restored position.

const INDEX_KEY = '__TSR_index'
const hrefs: string[] = []
let currentIndex = 0

function indexOf(state: unknown): number | undefined {
  const index = (state as Record<string, unknown> | undefined)?.[INDEX_KEY]
  return typeof index === 'number' ? index : undefined
}

export function initNavHistory(history: RouterHistory): void {
  const record = (pushed: boolean): void => {
    const index = indexOf(history.location.state)
    if (index === undefined) return
    // A push discards every forward entry, as the browser does.
    if (pushed) hrefs.length = index
    hrefs[index] = history.location.href
    currentIndex = index
  }
  record(false)
  history.subscribe(({ action }) => record(action.type === 'PUSH'))
}

/** The previous entry's href, if it's known. */
export function previousHref(): string | undefined {
  return currentIndex > 0 ? hrefs[currentIndex - 1] : undefined
}
