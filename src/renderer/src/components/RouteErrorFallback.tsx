import { useEffect } from 'react'
import type { ErrorComponentProps } from '@tanstack/react-router'
import ErrorFallback from './ErrorFallback'

// Route-render errors are caught by TanStack Router's own error boundary
// before they'd ever reach <ErrorBoundary>, so it needs its own reporting +
// fallback UI rather than relying on the outer one.
export default function RouteErrorFallback({
  error,
  reset,
  fullScreen = false
}: ErrorComponentProps & { fullScreen?: boolean }): React.JSX.Element {
  useEffect(() => {
    const message = error instanceof Error ? error.message : String(error)
    const stack = error instanceof Error ? error.stack : undefined
    window.api.reportRendererError(message, stack).catch(() => {})
  }, [error])

  return <ErrorFallback onReset={reset} resetLabel="Try Again" fullScreen={fullScreen} />
}
