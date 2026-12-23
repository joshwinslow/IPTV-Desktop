import { useState } from 'react'
import {
  ChevronDown,
  ChevronsUpDown,
  Clapperboard,
  Film,
  Home,
  ListVideo,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  RefreshCw,
  Settings,
  Star,
  Trash2,
  Tv
} from 'lucide-react'
import { Link, useRouter, useLocation, type LinkProps } from '@tanstack/react-router'
import { cn } from '@/lib/utils'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger
} from '@renderer/components/ui/context-menu'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@renderer/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip'
import ChannelListNameDialog from '@renderer/components/ChannelListNameDialog'
import {
  deleteChannelList,
  renameChannelList,
  useChannelLists,
  type ChannelList
} from '@renderer/lib/channelLists'
import { installUpdate, useUpdateState } from '@renderer/lib/updateState'
import {
  setActiveSource,
  sourceDisplayName,
  useActiveSource,
  useSources,
  type XtreamSource
} from '@renderer/lib/sources'

// Real <Link>s rather than buttons calling router.navigate: links get the
// router's hover/focus preloading (defaultPreload: 'intent' in main.tsx) and
// are announced as links to assistive tech.
type NavPath = LinkProps['to']

interface NavItem {
  label: string
  path: NavPath
  icon: React.ReactNode
}

const iconClass = 'size-5 md:size-5 lg:size-[22px] xl:size-6 2xl:size-6'

// Home, then the three browse roots. "Live TV" rather than "Categories": all
// three are category grids, so the old label stopped distinguishing anything
// once Movies and Series joined it (the breadcrumbs already said Live TV).
const navItems: NavItem[] = [
  { label: 'Home', path: '/', icon: <Home className={iconClass} /> },
  { label: 'Live TV', path: '/categories', icon: <Tv className={iconClass} /> },
  { label: 'Movies', path: '/movies', icon: <Film className={iconClass} /> },
  { label: 'Series', path: '/series', icon: <Clapperboard className={iconClass} /> }
]

const favoritesSubItems: { label: string; path: NavPath }[] = [
  { label: 'Channels', path: '/favorites' },
  { label: 'Categories', path: '/favorites/categories' }
]

// Shared by the nav links and the Channel Lists section header so the
// collapsible section reads as part of the same nav.
const rowClass =
  'w-full flex items-center gap-2.5 md:gap-3 lg:gap-3 xl:gap-3.5 2xl:gap-3.5 px-2.5 md:px-3 lg:px-3 xl:px-3.5 2xl:px-3.5 py-2 md:py-2.5 lg:py-2.5 xl:py-3 2xl:py-3 rounded-md text-[13px] md:text-[14px] lg:text-[14px] xl:text-[15px] 2xl:text-[15px] font-medium transition-colors text-left'

// Collapsed-rail variant: same vertical rhythm, icon centered, no label.
const railRowClass =
  'w-full flex items-center justify-center py-2 md:py-2.5 lg:py-2.5 xl:py-3 2xl:py-3 rounded-md transition-colors'

const activeRowClass =
  'text-primary-ink bg-primary/12 font-semibold shadow-[inset_0_1px_0_0_var(--glass-highlight)]'
const idleRowClass = 'text-on-surface-variant hover:bg-surface-container-high'

export default function AppSidebar({
  collapsed,
  onToggle
}: {
  collapsed: boolean
  onToggle: () => void
}): React.JSX.Element {
  const router = useRouter()
  const location = useLocation()
  const channelLists = useChannelLists()
  const sources = useSources()
  const activeSource = useActiveSource()
  const updateState = useUpdateState()
  const [listsOpen, setListsOpen] = useState(true)
  // Collapsed-rail flyout state. The tooltip on the same trigger must be
  // controlled too: Radix re-opens it when the closing menu focuses the
  // trigger, leaving it stuck on screen with the cursor elsewhere.
  const [listsMenuOpen, setListsMenuOpen] = useState(false)
  const [listsTooltipOpen, setListsTooltipOpen] = useState(false)
  // List being renamed; the rename dialog is open while set.
  const [renaming, setRenaming] = useState<ChannelList | null>(null)

  const [favoritesOpen, setFavoritesOpen] = useState(true)
  const [favoritesMenuOpen, setFavoritesMenuOpen] = useState(false)
  const [favoritesTooltipOpen, setFavoritesTooltipOpen] = useState(false)

  // Each browse root stays highlighted while the user is anywhere beneath it
  // (a category grid, a poster grid, a detail page).
  const isActive = (path: NavPath): boolean => {
    if (path === '/') return location.pathname === '/'
    return location.pathname === path || location.pathname.startsWith(`${path}/`)
  }

  const handleDelete = (list: ChannelList): void => {
    deleteChannelList(list.id)
    // Don't leave the user on the page of a list that no longer exists.
    if (location.pathname === `/lists/${list.id}`) {
      router.navigate({ to: '/' })
    }
  }

  const anyListActive = location.pathname.startsWith('/lists/')
  const anyFavoritesActive = location.pathname.startsWith('/favorites')

  // Switching sources swaps the entire channel/category/guide universe (and
  // the favorites/lists scoped to it), so any source-specific page the user
  // is currently on (category detail, a list, favorites) would be invalid
  // under the new source. Always land on Home instead of trying to preserve
  // location. Navigate before invalidating - invalidating first would re-run
  // the *current* route's loader against the new source before the nav away.
  const switchSource = async (id: string): Promise<void> => {
    if (id === activeSource?.id) return
    setActiveSource(id)
    await router.navigate({ to: '/' })
    router.invalidate()
  }

  const showSourceSwitcher = !collapsed && sources.length > 0

  return (
    <div className="flex flex-col h-full py-3 md:py-3.5 lg:py-4 xl:py-4 2xl:py-4">
      {/* Source switcher + collapse/expand toggle */}
      <div
        className={cn(
          'flex items-center gap-1 px-2.5 md:px-3 lg:px-3 xl:px-3.5 2xl:px-3.5 pb-2',
          collapsed ? 'justify-center' : showSourceSwitcher ? 'justify-between' : 'justify-end'
        )}
      >
        {showSourceSwitcher && (
          <SourceSwitcher sources={sources} activeSource={activeSource} onSwitch={switchSource} />
        )}
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              onClick={onToggle}
              aria-expanded={!collapsed}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="flex-shrink-0 p-2 rounded-md hover:bg-surface-container-high text-on-surface-variant transition-colors"
            >
              {collapsed ? (
                <PanelLeftOpen className={iconClass} />
              ) : (
                <PanelLeftClose className={iconClass} />
              )}
            </button>
          </TooltipTrigger>
          <TooltipContent side="right">
            {collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          </TooltipContent>
        </Tooltip>
      </div>

      {/* Main nav */}
      <nav className="flex-1 min-h-0 flex flex-col gap-0.5 px-2.5 md:px-3 lg:px-3 xl:px-3.5 2xl:px-3.5 overflow-y-auto">
        {navItems.map((item) => (
          <NavLink key={item.path} item={item} active={isActive(item.path)} collapsed={collapsed} />
        ))}

        {/* Favorites — collapsible section (Channels / Categories) when
            expanded, flyout menu from the rail icon when collapsed. Mirrors
            the Channel Lists section below, but with a fixed pair of
            sub-items instead of a dynamic list. */}
        {collapsed ? (
          <DropdownMenu
            open={favoritesMenuOpen}
            onOpenChange={(open) => {
              setFavoritesMenuOpen(open)
              setFavoritesTooltipOpen(false)
            }}
          >
            <Tooltip
              open={favoritesTooltipOpen && !favoritesMenuOpen}
              onOpenChange={setFavoritesTooltipOpen}
            >
              <DropdownMenuTrigger asChild>
                <TooltipTrigger asChild>
                  <button
                    aria-label="Favorites"
                    className={cn(railRowClass, anyFavoritesActive ? activeRowClass : idleRowClass)}
                  >
                    <Star className={iconClass} />
                  </button>
                </TooltipTrigger>
              </DropdownMenuTrigger>
              <TooltipContent side="right">Favorites</TooltipContent>
            </Tooltip>
            <DropdownMenuContent
              side="right"
              align="start"
              onCloseAutoFocus={(event) => event.preventDefault()}
            >
              <DropdownMenuLabel>Favorites</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {favoritesSubItems.map((item) => (
                <DropdownMenuItem key={item.path} asChild>
                  <Link to={item.path}>
                    <span className="truncate">{item.label}</span>
                  </Link>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <>
            <button
              onClick={() => setFavoritesOpen((open) => !open)}
              aria-expanded={favoritesOpen}
              className={cn(rowClass, idleRowClass)}
            >
              <Star className={iconClass} />
              <span className="flex-1">Favorites</span>
              <ChevronDown
                className={cn('size-4 transition-transform', !favoritesOpen && '-rotate-90')}
              />
            </button>
            {favoritesOpen &&
              favoritesSubItems.map((item) => {
                const active = location.pathname === item.path
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      rowClass,
                      'pl-10 md:pl-11 lg:pl-11 xl:pl-12 2xl:pl-12',
                      active ? activeRowClass : idleRowClass
                    )}
                  >
                    <span className="flex-1 truncate">{item.label}</span>
                  </Link>
                )
              })}
          </>
        )}

        {/* Channel Lists — collapsible section when expanded, flyout menu
            from the rail icon when collapsed */}
        {collapsed ? (
          <DropdownMenu
            open={listsMenuOpen}
            onOpenChange={(open) => {
              setListsMenuOpen(open)
              setListsTooltipOpen(false)
            }}
          >
            <Tooltip open={listsTooltipOpen && !listsMenuOpen} onOpenChange={setListsTooltipOpen}>
              <DropdownMenuTrigger asChild>
                <TooltipTrigger asChild>
                  <button
                    aria-label="Channel Lists"
                    className={cn(railRowClass, anyListActive ? activeRowClass : idleRowClass)}
                  >
                    <ListVideo className={iconClass} />
                  </button>
                </TooltipTrigger>
              </DropdownMenuTrigger>
              <TooltipContent side="right">Channel Lists</TooltipContent>
            </Tooltip>
            <DropdownMenuContent
              side="right"
              align="start"
              // Keep focus off the trigger on close — focusing it is what
              // fires the tooltip without the pointer being there.
              onCloseAutoFocus={(event) => event.preventDefault()}
            >
              <DropdownMenuLabel>Channel Lists</DropdownMenuLabel>
              {channelLists.length === 0 ? (
                <DropdownMenuLabel className="max-w-52 font-normal whitespace-normal">
                  Right-click a channel in the guide to create one
                </DropdownMenuLabel>
              ) : (
                <>
                  <DropdownMenuSeparator />
                  {channelLists.map((list) => (
                    <DropdownMenuItem key={list.id} asChild>
                      <Link to="/lists/$listId" params={{ listId: list.id }}>
                        <ListVideo />
                        <span className="truncate">{list.name}</span>
                      </Link>
                    </DropdownMenuItem>
                  ))}
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <>
            <button
              onClick={() => setListsOpen((open) => !open)}
              aria-expanded={listsOpen}
              className={cn(rowClass, idleRowClass)}
            >
              <ListVideo className={iconClass} />
              <span className="flex-1">Channel Lists</span>
              <ChevronDown
                className={cn('size-4 transition-transform', !listsOpen && '-rotate-90')}
              />
            </button>
            {listsOpen &&
              (channelLists.length === 0 ? (
                <p className="px-2.5 md:px-3 lg:px-3 xl:px-3.5 2xl:px-3.5 py-1.5 pl-10 md:pl-11 lg:pl-11 xl:pl-12 2xl:pl-12 text-[12px] md:text-[12px] lg:text-[12px] xl:text-[12px] 2xl:text-[12px] leading-snug text-muted-foreground">
                  Right-click a channel in the guide to create one
                </p>
              ) : (
                channelLists.map((list) => {
                  const active = location.pathname === `/lists/${list.id}`
                  return (
                    <ContextMenu key={list.id}>
                      <ContextMenuTrigger asChild>
                        <Link
                          to="/lists/$listId"
                          params={{ listId: list.id }}
                          aria-current={active ? 'page' : undefined}
                          className={cn(
                            rowClass,
                            'pl-10 md:pl-11 lg:pl-11 xl:pl-12 2xl:pl-12',
                            active ? activeRowClass : idleRowClass
                          )}
                        >
                          <span className="flex-1 truncate">{list.name}</span>
                        </Link>
                      </ContextMenuTrigger>
                      <ContextMenuContent>
                        <ContextMenuItem onClick={() => setRenaming(list)}>
                          <Pencil />
                          Rename
                        </ContextMenuItem>
                        <ContextMenuItem
                          className="text-destructive focus:text-destructive [&_svg]:text-destructive"
                          onClick={() => handleDelete(list)}
                        >
                          <Trash2 />
                          Delete
                        </ContextMenuItem>
                      </ContextMenuContent>
                    </ContextMenu>
                  )
                })
              ))}
          </>
        )}
      </nav>

      {/* Footer: update prompt (only once a download is ready) + Settings */}
      <div className="mt-auto px-2.5 md:px-3 lg:px-3 xl:px-3.5 2xl:px-3.5 pt-3 md:pt-3.5 lg:pt-4 xl:pt-4 2xl:pt-4 border-t border-outline-variant">
        {updateState.status === 'ready' && (
          <UpdateButton version={updateState.version} collapsed={collapsed} />
        )}
        <NavLink
          item={{ label: 'Settings', path: '/settings', icon: <Settings className={iconClass} /> }}
          active={location.pathname === '/settings'}
          collapsed={collapsed}
        />
      </div>

      <ChannelListNameDialog
        open={renaming !== null}
        onOpenChange={(open) => {
          if (!open) setRenaming(null)
        }}
        title="Rename Channel List"
        submitLabel="Save"
        initialName={renaming?.name ?? ''}
        onSubmit={(name) => {
          if (renaming) renameChannelList(renaming.id, name)
        }}
      />
    </div>
  )
}

// Expanded-sidebar-only dropdown for switching between provider sources —
// left of the collapse toggle, hidden entirely on the collapsed icon rail
// (there's no room for a truncated name there, and switching sources is not
// a frequent-enough action to warrant a flyout on the rail).
function SourceSwitcher({
  sources,
  activeSource,
  onSwitch
}: {
  sources: XtreamSource[]
  activeSource: XtreamSource | null
  onSwitch: (id: string) => void
}): React.JSX.Element {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="flex-1 min-w-0 flex items-center gap-1.5 md:gap-2 lg:gap-2 xl:gap-2 2xl:gap-2 px-2.5 md:px-3 lg:px-3 xl:px-3.5 2xl:px-3.5 py-1.5 md:py-2 lg:py-2 xl:py-2 2xl:py-2 rounded-md text-[12px] md:text-[13px] lg:text-[13px] xl:text-[14px] 2xl:text-[14px] font-semibold text-foreground hover:bg-surface-container-high transition-colors">
          <span className="flex-1 min-w-0 truncate text-left">
            {activeSource ? sourceDisplayName(activeSource) : 'Select source'}
          </span>
          <ChevronsUpDown className="size-3.5 md:size-4 lg:size-4 xl:size-4 2xl:size-4 text-on-surface-variant flex-shrink-0" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="bottom" align="start" className="w-56">
        <DropdownMenuLabel>Sources</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {/* Radio semantics (role="menuitemradio" + aria-checked, via Radix)
            so screen readers get the active source, not just the sighted
            checkmark-equivalent dot. */}
        <DropdownMenuRadioGroup value={activeSource?.id} onValueChange={onSwitch}>
          {sources.map((source) => (
            <DropdownMenuRadioItem key={source.id} value={source.id}>
              <span className="truncate">{sourceDisplayName(source)}</span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/settings">Manage Sources…</Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function NavLink({
  item,
  active,
  collapsed
}: {
  item: NavItem
  active: boolean
  collapsed: boolean
}): React.JSX.Element {
  const link = (
    <Link
      to={item.path}
      aria-label={collapsed ? item.label : undefined}
      aria-current={active ? 'page' : undefined}
      className={cn(collapsed ? railRowClass : rowClass, active ? activeRowClass : idleRowClass)}
    >
      <span className={cn(active ? 'text-primary-ink' : 'text-on-surface-variant')}>
        {item.icon}
      </span>
      {!collapsed && <span className="flex-1">{item.label}</span>}
    </Link>
  )

  if (!collapsed) return link

  return (
    <Tooltip>
      <TooltipTrigger asChild>{link}</TooltipTrigger>
      <TooltipContent side="right">{item.label}</TooltipContent>
    </Tooltip>
  )
}

// Shown only when an update has finished downloading. Clicking restarts into
// the new version; ignoring it is fine, since it installs on the next quit.
function UpdateButton({
  version,
  collapsed
}: {
  version: string
  collapsed: boolean
}): React.JSX.Element {
  const button = (
    <button
      onClick={installUpdate}
      aria-label={collapsed ? `Restart to update to version ${version}` : undefined}
      className={cn(
        collapsed ? railRowClass : rowClass,
        'mb-1 text-primary-ink bg-primary/12 hover:bg-primary/20 font-semibold'
      )}
    >
      <RefreshCw className={iconClass} />
      {!collapsed && <span className="flex-1">Restart to update</span>}
    </button>
  )

  if (!collapsed) return button

  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent side="right">Restart to update to {version}</TooltipContent>
    </Tooltip>
  )
}
