// Ordering helpers for the Movies / Series browse rows, which the user can
// drag into any order (SortableRows). Pure and storage-free, so they're tested
// directly; the stores live in vodCategoryPrefs.ts and tmdbCategories.ts.

/**
 * Moves `activeId` to where `overId` is: before it when moving up, after it
 * when moving down (what a drag that ends over that row means). The list may
 * hold ids that aren't on screen (hidden, empty or still-loading rows); they
 * keep their places. Unknown ids leave the list as it is.
 */
export function movedTo<T>(
  list: readonly T[],
  idOf: (item: T) => string,
  activeId: string,
  overId: string
): T[] {
  const from = list.findIndex((item) => idOf(item) === activeId)
  const to = list.findIndex((item) => idOf(item) === overId)
  if (from < 0 || to < 0 || from === to) return [...list]
  const next = [...list]
  const [moved] = next.splice(from, 1)
  next.splice(to, 0, moved)
  return next
}

/**
 * The user's saved order applied to the panel's current categories. Saved ids
 * the panel no longer has drop out. A category the saved order doesn't know
 * (new since the last reorder) goes right after the category it follows in
 * panel order, so it lands among its neighbours rather than at the bottom.
 */
export function mergedOrder(panelIds: readonly string[], saved: readonly string[]): string[] {
  const present = new Set(panelIds)
  const result = saved.filter((id, i) => present.has(id) && saved.indexOf(id) === i)
  const placed = new Set(result)
  panelIds.forEach((id, i) => {
    if (placed.has(id)) return
    let at = 0
    for (let p = i - 1; p >= 0; p--) {
      const index = result.indexOf(panelIds[p])
      if (index >= 0) {
        at = index + 1
        break
      }
    }
    result.splice(at, 0, id)
    placed.add(id)
  })
  return result
}
