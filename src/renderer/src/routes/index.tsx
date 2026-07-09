import BreadCrumbs from '@renderer/components/BreadCrumbs'
import { createFileRoute, Link } from '@tanstack/react-router'
import { Home, Tv } from 'lucide-react'

export const Route = createFileRoute('/')({
  component: HomePage,
})

function HomePage(): React.JSX.Element {
  return (
    <div className="p-8 pt-4">
      {/* Breadcrumb */}
      <div className="mb-4">
        <BreadCrumbs crumbs={[{ label: 'Home' }]} />
      </div>

      <div className="mb-8">
        <h2 className="text-[24px] font-semibold leading-8 tracking-tight text-foreground mb-2">
          Welcome to IPTV Desktop
        </h2>
        <p className="text-[14px] text-on-surface-variant max-w-2xl">
          Your media dashboard. Jump into Live TV to browse channels, or check back soon for more.
        </p>
      </div>

      <div className="flex flex-col items-center justify-center gap-4 py-20 text-center border border-dashed border-outline-variant rounded-xl">
        <Home size={48} className="text-muted-foreground" />
        <p className="text-[14px] text-on-surface-variant max-w-sm">
          The home dashboard is coming soon.
        </p>
        <Link
          to="/categories"
          className="mt-2 flex items-center gap-2 px-6 py-2.5 bg-primary text-primary-foreground rounded text-[14px] font-semibold hover:opacity-90 transition-opacity"
        >
          <Tv size={16} />
          Browse Live TV
        </Link>
      </div>
    </div>
  )
}
