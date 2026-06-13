import { Outlet } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { Moon, Sun, Menu } from 'lucide-react'
import AppSidebar from './AppSidebar'

const SIDEBAR_WIDTH = 260

export default function Layout(): React.JSX.Element {
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [isDark, setIsDark] = useState(() => {
    return localStorage.getItem('lumina-theme') === 'dark'
  })

  useEffect(() => {
    const root = document.documentElement
    if (isDark) {
      root.classList.add('dark')
      localStorage.setItem('lumina-theme', 'dark')
    } else {
      root.classList.remove('dark')
      localStorage.setItem('lumina-theme', 'light')
    }
  }, [isDark])

  // Apply saved theme on mount before first render
  useEffect(() => {
    if (localStorage.getItem('lumina-theme') === 'dark') {
      document.documentElement.classList.add('dark')
    }
  }, [])

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      {/* Sidebar */}
      <aside
        className="fixed left-0 top-0 h-full bg-sidebar border-r border-outline-variant flex flex-col z-40 transition-transform duration-300"
        style={{
          width: SIDEBAR_WIDTH,
          transform: sidebarOpen ? 'translateX(0)' : `translateX(-${SIDEBAR_WIDTH}px)`,
        }}
      >
        <AppSidebar />
      </aside>

      {/* Main area — shifts right when sidebar is open */}
      <div
        className="flex flex-col flex-1 min-h-0 min-w-0 transition-[margin] duration-300"
        style={{ marginLeft: sidebarOpen ? SIDEBAR_WIDTH : 0 }}
      >
        {/* Top App Bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between px-8 bg-sidebar border-b border-outline-variant flex-shrink-0" style={{ height: 72 }}>
          <div className="flex items-center gap-4">
            <button
              onClick={() => setSidebarOpen((v) => !v)}
              className="p-2 rounded-full hover:bg-surface-container-high text-on-surface-variant transition-colors"
              aria-label="Toggle sidebar"
            >
              <Menu size={20} />
            </button>
            <span className="text-lg font-semibold tracking-tight text-primary select-none">
              Lumina
            </span>
          </div>

          <button
            onClick={() => setIsDark((v) => !v)}
            className="p-2 rounded-full hover:bg-surface-container-high text-on-surface-variant transition-colors"
            aria-label="Toggle theme"
          >
            {isDark ? <Sun size={20} /> : <Moon size={20} />}
          </button>
        </header>

        {/* Page content */}
        <main className="flex-1 min-h-0 overflow-auto">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
