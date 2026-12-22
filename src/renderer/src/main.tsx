import './styles/index.css'
import './styles/globals.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createRouter, RouterProvider, createHashHistory } from '@tanstack/react-router'
import { routeTree } from './routeTree.gen'
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClient } from './lib/queryClient'
import ErrorBoundary from './components/ErrorBoundary'
import RouteErrorFallback from './components/RouteErrorFallback'
import { initGestureNavigation } from './lib/gestureNavigation'
import { initNavHistory } from './lib/navHistory'
// Applies the persisted theme class at module load, before the first render,
// so the app never flashes the wrong theme on launch.
import './lib/theme'

const router = createRouter({
  routeTree,
  context: {},
  scrollRestoration: true,
  // A new navigation otherwise copies the previous page's scroll offsets onto
  // any element at the same DOM position, and every route's PageLayout body is
  // at the same position, so clicking into a category opened it part-way down.
  // Listed here, the body starts at the top on a push and is still restored on
  // back/forward.
  scrollToTopSelectors: ['[data-page-body]'],
  defaultStructuralSharing: true,
  // Preloads a route's chunk + loader on link hover/focus instead of waiting
  // for the click — the biggest route chunk (PlayerGuideSplit, ~1.2MB, hls.js)
  // otherwise only starts fetching after the user has already clicked in.
  defaultPreload: 'intent',
  defaultErrorComponent: RouteErrorFallback,
  // Browser history reads window.location, but the packaged app loads via
  // file://.../index.html - the router sees that absolute path instead of
  // "/" and can't match any route. Hash history sidesteps this since it
  // never depends on the outer file/http URL.
  history: createHashHistory()
})

// Errors outside React's tree (event handlers, timers, rejected promises)
// never reach ErrorBoundary; send them to the main-process log file so a
// packaged build leaves a trace. Capped so a loop can't flood the log.
const MAX_REPORTED_ERRORS = 20
let reportedErrors = 0
function reportError(reason: unknown): void {
  if (reportedErrors >= MAX_REPORTED_ERRORS) return
  reportedErrors++
  const err = reason instanceof Error ? reason : new Error(String(reason))
  window.api.reportRendererError(err.message, err.stack).catch(() => {})
}
window.addEventListener('error', (event) => reportError(event.error ?? event.message))
window.addEventListener('unhandledrejection', (event) => reportError(event.reason))

// Trackpad swipe / mouse-button back-forward navigation.
initGestureNavigation(router.history)
// Lets a breadcrumb to the previous page go back rather than push (BreadCrumbs.tsx).
initNavHistory(router.history)

// Register the router instance for type safety
declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </ErrorBoundary>
  </StrictMode>
)
