import { Home, Tv, Settings } from 'lucide-react'
import { useRouter, useLocation } from '@tanstack/react-router'
import { cn } from '@/lib/utils'

interface NavItem {
  label: string
  path: string
  icon: React.ReactNode
  disabled?: boolean
  badge?: string
}

const iconClass = 'size-5 md:size-5 lg:size-[22px] xl:size-6 2xl:size-6'

const mainNavItems: NavItem[] = [
  {
    label: 'Home',
    path: '/',
    icon: <Home className={iconClass} />
  },
  {
    label: 'Live TV',
    path: '/categories',
    icon: <Tv className={iconClass} />
  }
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
    <div className="flex flex-col h-full py-3 md:py-3.5 lg:py-4 xl:py-4 2xl:py-4">
      {/* Main nav */}
      <nav className="flex-1 flex flex-col gap-0.5 px-2.5 md:px-3 lg:px-3 xl:px-3.5 2xl:px-3.5">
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
      <div className="mt-auto px-2.5 md:px-3 lg:px-3 xl:px-3.5 2xl:px-3.5 pt-3 md:pt-3.5 lg:pt-4 xl:pt-4 2xl:pt-4 border-t border-outline-variant">
        <NavLink
          item={{ label: 'Settings', path: '/settings', icon: <Settings className={iconClass} /> }}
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
  onClick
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
        'w-full flex items-center gap-2.5 md:gap-3 lg:gap-3 xl:gap-3.5 2xl:gap-3.5 px-2.5 md:px-3 lg:px-3 xl:px-3.5 2xl:px-3.5 py-2 md:py-2.5 lg:py-2.5 xl:py-3 2xl:py-3 rounded-md text-[13px] md:text-[14px] lg:text-[14px] xl:text-[15px] 2xl:text-[15px] font-medium transition-colors text-left',
        active
          ? 'text-primary bg-primary/12 font-semibold shadow-[inset_0_1px_0_0_var(--glass-highlight)]'
          : 'text-on-surface-variant hover:bg-surface-container-high',
        item.disabled && 'opacity-50 cursor-not-allowed'
      )}
    >
      <span className={cn(active ? 'text-primary' : 'text-on-surface-variant')}>{item.icon}</span>
      <span className="flex-1">{item.label}</span>
      {item.badge && (
        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground tracking-wide uppercase">
          {item.badge}
        </span>
      )}
    </button>
  )
}
