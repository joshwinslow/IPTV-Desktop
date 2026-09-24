import Layout from '@renderer/components/Layout'
import RouteErrorFallback from '@renderer/components/RouteErrorFallback'
import { createRootRoute, type ErrorComponentProps } from '@tanstack/react-router'

export const Route = createRootRoute({
  component: Layout,
  // Same reporting + fallback as every other route (the router's
  // defaultErrorComponent), just sized to the viewport: an error here means
  // Layout itself didn't render, so there's no content area to fill.
  errorComponent: (props: ErrorComponentProps) => <RouteErrorFallback {...props} fullScreen />
})
