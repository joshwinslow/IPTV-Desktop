import './styles/index.css'
import './styles/globals.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createRouter, RouterProvider, createHashHistory } from '@tanstack/react-router'
import { routeTree } from './routeTree.gen'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import ErrorBoundary from './components/ErrorBoundary'
import RouteErrorFallback from './components/RouteErrorFallback'
import { initGestureNavigation } from './lib/gestureNavigation'
// Applies the persisted theme class at module load, before the first render,
// so the app never flashes the wrong theme on launch.
import './lib/theme'

const router = createRouter({
  routeTree,
  context: {},
  scrollRestoration: true,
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

// Trackpad swipe / mouse-button back-forward navigation.
initGestureNavigation(router.history)

const queryClient = new QueryClient()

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
