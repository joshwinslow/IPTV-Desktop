import './styles/index.css'
import './styles/globals.css';

import { StrictMode, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import {
  createRouter,
  RouterProvider,
  createHashHistory,
  type ErrorComponentProps,
} from '@tanstack/react-router';
import { routeTree } from './routeTree.gen';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ErrorBoundary from './components/ErrorBoundary';
import ErrorFallback from './components/ErrorFallback';
import { initGestureNavigation } from './lib/gestureNavigation';

// Route-render errors are caught by TanStack Router's own error boundary
// before they'd ever reach <ErrorBoundary> below, so it needs its own
// reporting + fallback UI rather than relying on the outer one.
function RouteErrorFallback({ error, reset }: ErrorComponentProps): React.JSX.Element {
  useEffect(() => {
    const message = error instanceof Error ? error.message : String(error)
    const stack = error instanceof Error ? error.stack : undefined
    window.api.reportRendererError(message, stack).catch(() => {})
  }, [error])

  return <ErrorFallback onReset={reset} resetLabel="Try Again" fullScreen={false} />
}

const router = createRouter({
  routeTree,
  context: {},
  scrollRestoration: true,
  defaultStructuralSharing: true,
  defaultErrorComponent: RouteErrorFallback,
  // Browser history reads window.location, but the packaged app loads via
  // file://.../index.html - the router sees that absolute path instead of
  // "/" and can't match any route. Hash history sidesteps this since it
  // never depends on the outer file/http URL.
  history: createHashHistory(),
})

// Trackpad swipe / mouse-button back-forward navigation.
initGestureNavigation(router.history)

const queryClient = new QueryClient()

// Applied before the first render so the app never flashes the wrong theme
// on launch.
if (window.api.initialSettings.theme === 'dark') {
  document.documentElement.classList.add('dark')
}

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
