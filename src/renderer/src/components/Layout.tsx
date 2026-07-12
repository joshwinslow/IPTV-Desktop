import { Outlet } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { Moon, Sun, Menu } from 'lucide-react'
import AppSidebar from './AppSidebar'

const SIDEBAR_WIDTH = 260
const HEADER_HEIGHT = 60

// The native titlebar is hidden on macOS/Windows (see main/index.ts) and
// replaced by this slim strip rendered above the app: it hosts the OS window
// controls, acts as the drag region, and is colored bg-sidebar so it always
// matches the app header's theme. Keep OVERLAY_HEIGHT in sync with the
// titleBarOverlay height in main/index.ts.
const OVERLAY_HEIGHT = 32
// On Windows the native control buttons are painted opaquely over the full
// overlay rect (0..OVERLAY_HEIGHT), so a border drawn flush with it gets
// clipped wherever the buttons sit. Render the strip a few px taller than
// the overlay so the border falls just below the button-covered area.
const TITLEBAR_HEIGHT = OVERLAY_HEIGHT + 3
const platform = window.electron.process.platform
const hasCustomTitlebar = platform === 'darwin' || platform === 'win32'
const drag = { WebkitAppRegion: 'drag' } as React.CSSProperties

export default function Layout(): React.JSX.Element {
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [isDark, setIsDark] = useState(() => window.api.initialSettings.theme === 'dark')

  useEffect(() => {
    const root = document.documentElement
    if (isDark) {
      root.classList.add('dark')
    } else {
      root.classList.remove('dark')
    }
    window.api.updateSettings({ theme: isDark ? 'dark' : 'light' })
  }, [isDark])

  return (
    <div className="flex flex-col h-screen overflow-hidden app-ambient">
      {/* Window titlebar — distinct glass strip above the app */}
      {hasCustomTitlebar && (
        <div
          className="flex-shrink-0 glass-chrome border-b border-outline-variant"
          style={{ height: TITLEBAR_HEIGHT, ...drag }}
        />
      )}

      <div className="relative flex flex-1 min-h-0 overflow-hidden">
        {/* Sidebar */}
        <aside
          className="absolute left-0 top-0 h-full glass-chrome border-r border-outline-variant flex flex-col z-40 transition-transform duration-300"
          style={{
            width: SIDEBAR_WIDTH,
            transform: sidebarOpen ? 'translateX(0)' : `translateX(-${SIDEBAR_WIDTH}px)`
          }}
        >
          <AppSidebar />
        </aside>

        {/* Main area — shifts right when sidebar is open */}
        <div
          className="relative flex flex-col flex-1 min-h-0 min-w-0 transition-[margin] duration-300"
          style={{ marginLeft: sidebarOpen ? SIDEBAR_WIDTH : 0 }}
        >
          {/* Top App Bar — floats over the scroll area so content passes
              under the glass instead of stopping above it */}
          <header
            className="absolute top-0 left-0 right-0 z-30 flex items-center justify-between px-6 md:px-7 lg:px-8 xl:px-8 2xl:px-8 glass-chrome glass-highlight-top border-b border-outline-variant"
            style={{ height: HEADER_HEIGHT }}
          >
            <div className="flex items-center gap-3 md:gap-3.5 lg:gap-4 xl:gap-4 2xl:gap-4">
              <button
                onClick={() => setSidebarOpen((v) => !v)}
                className="p-2 rounded-full hover:bg-surface-container-high text-on-surface-variant transition-colors"
                aria-label="Toggle sidebar"
              >
                <Menu className="size-[18px] md:size-5 lg:size-5 xl:size-5 2xl:size-5" />
              </button>
              <span className="text-[14px] md:text-[15px] lg:text-[15px] xl:text-[16px] 2xl:text-[16px] font-semibold tracking-tight text-foreground select-none">
                IPTV Desktop
              </span>
            </div>

            <button
              onClick={() => setIsDark((v) => !v)}
              className="p-2 rounded-full hover:bg-surface-container-high text-on-surface-variant transition-colors"
              aria-label="Toggle theme"
            >
              {isDark ? (
                <Sun className="size-[18px] md:size-5 lg:size-5 xl:size-5 2xl:size-5" />
              ) : (
                <Moon className="size-[18px] md:size-5 lg:size-5 xl:size-5 2xl:size-5" />
              )}
            </button>
          </header>

          {/* Page content — padding keeps content below the floating header;
              scrolled content slides beneath it */}
          <main className="flex-1 min-h-0 overflow-auto" style={{ paddingTop: HEADER_HEIGHT }}>
            <Outlet />
          </main>
        </div>
      </div>
    </div>
  )
}
