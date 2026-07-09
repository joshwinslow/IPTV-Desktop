import { Component, type ErrorInfo, type ReactNode } from 'react'
import ErrorFallback from './ErrorFallback'

interface Props {
  children: ReactNode
}

interface State {
  error: Error | null
}

// Catches errors outside the router tree (e.g. in providers wrapping
// RouterProvider). Route-render errors are caught by the router's own
// defaultErrorComponent instead - see main.tsx.
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    window.api
      .reportRendererError(error.message, error.stack ?? info.componentStack ?? undefined)
      .catch(() => {})
  }

  render(): ReactNode {
    if (!this.state.error) return this.props.children
    return <ErrorFallback onReset={() => window.location.reload()} />
  }
}
