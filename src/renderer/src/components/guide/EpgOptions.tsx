import { Clock, LayoutGrid, Rows3 } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip'
import SortDropdown, {
  glassPillIconButtonClass,
  type SortOption
} from '@renderer/components/SortDropdown'
import { setGuideSortMode, useGuideSortState, type GuideSortMode } from '@renderer/lib/guideSort'
import { setGuideViewMode, useGuideViewMode } from '@renderer/lib/guideViewMode'
import { jumpToNow } from '@renderer/lib/guideJumpToNow'
import { setGuideFilterText, useGuideFilterText } from '@renderer/lib/guideFilter'
import FilterInput from '@renderer/components/FilterInput'

const SORT_OPTIONS: SortOption<GuideSortMode>[] = [
  { value: 'number', label: 'Channel Number' },
  { value: 'alphabetical', label: 'A–Z' },
  { value: 'favorites', label: 'Favorites First' }
]

// Floating glass pill for the guide's viewing controls (view mode + sort +
// jump to now), plus a filter box that narrows the guide below to channels
// whose name or currently-loaded programs match — both live entirely on data
// the guide already has in memory, so the filter is instant with no fetch.
// Lives in the breadcrumb row rather than inside the guide's own tight
// sticky corner cell, which only had room for icon-only buttons.
export default function EpgOptions(): React.JSX.Element {
  const sortMode = useGuideSortState().mode
  const viewMode = useGuideViewMode()
  const filterText = useGuideFilterText()

  return (
    <div className="flex items-center gap-2">
      <FilterInput value={filterText} onChange={setGuideFilterText} placeholder="Search" />

      <div className="flex items-center gap-0.5 px-1 py-1 rounded-full glass-panel">
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              onClick={() => setGuideViewMode('grid')}
              aria-label="Grid view"
              aria-pressed={viewMode === 'grid'}
              className={
                viewMode === 'grid'
                  ? glassPillIconButtonClass.replace(
                      'text-on-surface-variant',
                      'text-foreground bg-surface-container-highest'
                    )
                  : glassPillIconButtonClass
              }
            >
              <LayoutGrid className="size-4 md:size-4 lg:size-[18px] xl:size-[18px] 2xl:size-[18px]" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="bottom">Grid view</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <button
              onClick={() => setGuideViewMode('table')}
              aria-label="Table view"
              aria-pressed={viewMode === 'table'}
              className={
                viewMode === 'table'
                  ? glassPillIconButtonClass.replace(
                      'text-on-surface-variant',
                      'text-foreground bg-surface-container-highest'
                    )
                  : glassPillIconButtonClass
              }
            >
              <Rows3 className="size-4 md:size-4 lg:size-[18px] xl:size-[18px] 2xl:size-[18px]" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="bottom">Table view</TooltipContent>
        </Tooltip>

        <div className="w-px h-4 bg-outline-variant/60" />

        {/* The table sorts via clickable column headers instead — this
            dropdown only applies to the grid, which has no headers of its
            own to click. */}
        {viewMode === 'grid' && (
          <>
            <SortDropdown
              ariaLabel="Sort channels"
              menuLabel="Sort channels by"
              value={sortMode}
              options={SORT_OPTIONS}
              onChange={setGuideSortMode}
            />
            <div className="w-px h-4 bg-outline-variant/60" />
          </>
        )}

        <Tooltip>
          <TooltipTrigger asChild>
            <button
              onClick={jumpToNow}
              aria-label="Jump to Now"
              className={glassPillIconButtonClass}
            >
              <Clock className="size-4 md:size-4 lg:size-[18px] xl:size-[18px] 2xl:size-[18px]" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="bottom">Jump to Now</TooltipContent>
        </Tooltip>
      </div>
    </div>
  )
}
