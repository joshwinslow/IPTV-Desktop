import type { RouterHistory } from '@tanstack/react-router'

// Electron doesn't translate macOS trackpad swipes (or mouse back/forward
// buttons) into history navigation the way Chrome does, so two-finger swipes
// arrive here as plain wheel events and have to be turned into router
// back/forward manually. Three-finger swipes never reach the renderer at all —
// those are handled by the BrowserWindow 'swipe' event in src/main/index.ts.

// Accumulated horizontal wheel delta before a swipe navigates. High enough
// that a diagonal scroll flick doesn't false-positive.
const SWIPE_THRESHOLD = 100

// A pause this long between wheel events ends the current gesture. Trackpad
// streams (including momentum after fingers lift) tick every ~16ms, so any
// larger gap means the user started a new swipe.
const GESTURE_END_MS = 200

type SwipeDirection = 'back' | 'forward'

// A swipe over a horizontally scrollable region (the EPG grid) must scroll it,
// not navigate. Like Chrome's overscroll navigation, a gesture only qualifies
// if every scrollable ancestor is already at the edge the swipe pushes past
// when the gesture begins.
function startsAtScrollEdge(target: EventTarget | null, direction: SwipeDirection): boolean {
  let el = target instanceof Element ? target : null
  for (; el; el = el.parentElement) {
    if (el.scrollWidth - el.clientWidth <= 1) continue
    const { overflowX } = getComputedStyle(el)
    if (overflowX !== 'auto' && overflowX !== 'scroll') continue
    if (direction === 'back' && el.scrollLeft > 0) return false
    if (direction === 'forward' && el.scrollLeft + el.clientWidth < el.scrollWidth - 1) {
      return false
    }
  }
  return true
}

export function initGestureNavigation(history: RouterHistory): void {
  const navigate = (direction: SwipeDirection): void => {
    if (direction === 'back') {
      if (history.canGoBack()) history.back()
    } else {
      // No canGoForward() on RouterHistory; forward() is a no-op at the end
      // of the stack.
      history.forward()
    }
  }

  let accumX = 0
  let accumY = 0
  let direction: SwipeDirection = 'back'
  let eligible = false
  let consumed = false
  let lastEventTime = -Infinity

  window.addEventListener(
    'wheel',
    (e) => {
      // ctrlKey marks trackpad pinch-zoom; defaultPrevented means a component
      // (element handlers run before this window-level one) claimed the event.
      if (e.defaultPrevented || e.ctrlKey) return

      const isNewGesture = e.timeStamp - lastEventTime > GESTURE_END_MS
      lastEventTime = e.timeStamp

      if (isNewGesture) {
        accumX = 0
        accumY = 0
        consumed = false
        // Only a gesture that begins horizontally can navigate; deltaX < 0 is
        // fingers moving right under natural scrolling, i.e. "back" — matching
        // Chrome, which keys off scroll direction rather than finger direction.
        eligible = Math.abs(e.deltaX) > Math.abs(e.deltaY)
        if (eligible) {
          direction = e.deltaX < 0 ? 'back' : 'forward'
          eligible = startsAtScrollEdge(e.target, direction)
        }
      }

      if (!eligible || consumed) return

      accumX += e.deltaX
      accumY += e.deltaY

      // Require the gesture to stay decisively horizontal over its whole run,
      // not just at the first event.
      if (Math.abs(accumX) > SWIPE_THRESHOLD && Math.abs(accumX) > 2 * Math.abs(accumY)) {
        consumed = true
        navigate(direction)
      }
    },
    { passive: true }
  )

  // Mouse back/forward side buttons. Windows/Linux deliver these as
  // app-command in the main process, but macOS only surfaces them as
  // button-3/4 pointer events.
  window.addEventListener('mouseup', (e) => {
    if (e.button === 3) navigate('back')
    else if (e.button === 4) navigate('forward')
  })
}
