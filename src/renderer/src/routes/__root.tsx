import Layout from '@renderer/components/Layout'
import { createRootRoute, useRouter, type ErrorComponentProps } from '@tanstack/react-router'
import { TriangleAlert } from 'lucide-react'

export const Route = createRootRoute({
  component: RootComponent,
  errorComponent: RootErrorComponent
})

function RootComponent(): React.JSX.Element {
  return (
    <>
      <Layout />
    </>
  )
}

function RootErrorComponent({ error }: ErrorComponentProps): React.JSX.Element {
  const router = useRouter()
  return (
    <div className="flex flex-col items-center justify-center h-screen gap-4 p-12 text-center">
      <TriangleAlert size={48} className="text-muted-foreground" />
      <h2 className="text-[24px] font-semibold text-foreground">Something went wrong</h2>
      <p className="text-[14px] text-on-surface-variant max-w-sm">
        {error.message || 'An unexpected error occurred.'}
      </p>
      <button
        onClick={() => router.invalidate()}
        className="mt-2 px-6 py-2.5 bg-primary text-primary-foreground rounded text-[14px] font-semibold hover:opacity-90 transition-opacity"
      >
        Try again
      </button>
    </div>
  )
}
