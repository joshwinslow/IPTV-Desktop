import { Home, Tv, Settings, VideoOff } from 'lucide-react'
import { useRouter, useLocation } from '@tanstack/react-router'
import { cn } from '@/lib/utils'

interface NavItem {
  label: string
  path: string
  icon: React.ReactNode
  disabled?: boolean
  badge?: string
}

const mainNavItems: NavItem[] = [
  {
    label: 'Home',
    path: '/',
    icon: <Home size={20} />,
  },
  {
    label: 'Live TV',
    path: '/categories',
    icon: <Tv size={20} />,
  },
  {
    label: 'VOD',
    path: '/vod',
    icon: <VideoOff size={20} />,
    disabled: true,
    badge: 'Soon',
  },
]

export default function AppSidebar(): React.JSX.Element {
  const router = useRouter()
  const location = useLocation()

  const navigate = (path: string) => router.navigate({ to: path })

  const isActive = (path: string) => {
    if (path === '/categories') {
      return location.pathname.startsWith('/categories')
    }
    return location.pathname === path
  }

  return (
    <div className="flex flex-col h-full py-4">
      {/* Branding */}
      <div className="px-6 mb-8">
        <h1 className="text-[18px] font-semibold leading-6 tracking-tight text-primary">
          EPG Premium
        </h1>
        <p className="text-[13px] text-on-surface-variant mt-0.5">Media Dashboard</p>
      </div>

      {/* Main nav */}
      <nav className="flex-1 flex flex-col gap-0.5 px-3">
        {mainNavItems.map((item) => (
          <NavLink
            key={item.path}
            item={item}
            active={isActive(item.path)}
            onClick={() => !item.disabled && navigate(item.path)}
          />
        ))}
      </nav>

      {/* Footer: Settings */}
      <div className="mt-auto px-3 pt-4 border-t border-outline-variant">
        <NavLink
          item={{ label: 'Settings', path: '/settings', icon: <Settings size={20} /> }}
          active={location.pathname === '/settings'}
          onClick={() => navigate('/settings')}
        />
      </div>
    </div>
  )
}

function NavLink({
  item,
  active,
  onClick,
}: {
  item: NavItem
  active: boolean
  onClick: () => void
}) {
  return (
    <button
      onClick={onClick}
      disabled={item.disabled}
      className={cn(
        'w-full flex items-center gap-3 px-3 py-2.5 rounded text-[14px] font-medium transition-colors text-left relative',
        active
          ? 'text-primary bg-primary/8 font-semibold'
          : 'text-on-surface-variant hover:bg-surface-container-high',
        item.disabled && 'opacity-50 cursor-not-allowed',
      )}
    >
      {/* Active indicator bar */}
      {active && (
        <span className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-6 bg-primary rounded-r" />
      )}
      <span className={cn(active ? 'text-primary' : 'text-on-surface-variant')}>{item.icon}</span>
      <span className="flex-1">{item.label}</span>
      {item.badge && (
        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-muted text-muted-foreground tracking-wide uppercase">
          {item.badge}
        </span>
      )}
    </button>
  )
}
