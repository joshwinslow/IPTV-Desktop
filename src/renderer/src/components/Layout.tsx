import { Outlet } from '@tanstack/react-router'
import { useState } from 'react'
import AppSidebar from './AppSidebar'
import ErrorFallback from './ErrorFallback'
import FirstRunSetup from './FirstRunSetup'
import { ensureSourcesLoaded, useSources, useSourcesStatus } from '@renderer/lib/sources'

const SIDEBAR_WIDTH = 260
// Collapsed icon rail — wide enough for the centered icon buttons.
const SIDEBAR_RAIL_WIDTH = 64
const SIDEBAR_COLLAPSED_KEY = 'iptv-desktop-sidebar-collapsed'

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
const platform = window.api.platform
const hasCustomTitlebar = platform === 'darwin' || platform === 'win32'
const drag = { WebkitAppRegion: 'drag' } as React.CSSProperties

export default function Layout(): React.JSX.Element {
  const sourcesStatus = useSourcesStatus()
  const sources = useSources()
  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true'
  )

  const toggleSidebar = (): void => {
    setCollapsed((prev) => {
      const next = !prev
      localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(next))
      return next
    })
  }

  return (
    <div className="flex flex-col h-screen overflow-hidden app-ambient">
      {/* Window titlebar — distinct glass strip above the app */}
      {hasCustomTitlebar && (
        <div
          className="flex-shrink-0 glass-chrome border-b border-outline-variant"
          style={{ height: TITLEBAR_HEIGHT, ...drag }}
        />
      )}

      {/* Until sources finish loading over IPC, show nothing but the ambient
          backdrop — otherwise a fresh source list flashes FirstRunSetup on
          every launch before the real list arrives. */}
      {sourcesStatus === 'error' ? (
        <div className="flex-1 min-h-0">
          <ErrorFallback
            onReset={() => void ensureSourcesLoaded().catch(() => {})}
            resetLabel="Try Again"
            fullScreen={false}
          />
        </div>
      ) : sourcesStatus === 'ready' && sources.length === 0 ? (
        <FirstRunSetup />
      ) : sourcesStatus === 'ready' ? (
        <div className="flex flex-1 min-h-0 overflow-hidden gap-3">
          {/* Sidebar — floating glass panel inset from every edge, collapsing
              to an icon rail. Pages carry their own padding, so the gap-3 above
              is the only structural spacing between it and the content. */}
          <aside
            className="flex-shrink-0 my-3 ml-3 glass-panel rounded-2xl overflow-hidden transition-[width] duration-300"
            style={{ width: collapsed ? SIDEBAR_RAIL_WIDTH : SIDEBAR_WIDTH }}
          >
            {/* Inner wrapper jumps straight to the target width while the aside
                animates and clips it — otherwise labels wrap in the mid-animation
                widths and force a transient vertical scrollbar. */}
            <div
              className="h-full"
              style={{ width: collapsed ? SIDEBAR_RAIL_WIDTH : SIDEBAR_WIDTH }}
            >
              <AppSidebar collapsed={collapsed} onToggle={toggleSidebar} />
            </div>
          </aside>

          {/* Page content */}
          <main className="flex-1 min-h-0 min-w-0 overflow-auto">
            <Outlet />
          </main>
        </div>
      ) : null}
    </div>
  )
}
