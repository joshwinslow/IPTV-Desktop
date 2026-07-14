import { ArrowUpDown, Clock } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger
} from '@renderer/components/ui/dropdown-menu'
import { setGuideSortMode, useGuideSortMode, type GuideSortMode } from '@renderer/lib/guideSort'
import { jumpToNow } from '@renderer/lib/guideJumpToNow'
import { setGuideFilterText, useGuideFilterText } from '@renderer/lib/guideFilter'
import FilterInput from '@renderer/components/FilterInput'

const iconButtonClass =
  'flex items-center justify-center w-7 h-7 rounded-full text-on-surface-variant hover:bg-surface-container-highest hover:text-foreground transition-colors'

// Floating glass pill for the guide's two viewing controls (sort + jump to
// now), plus a filter box that narrows the guide below to channels whose
// name or currently-loaded programs match — both live entirely on data the
// guide already has in memory, so the filter is instant with no fetch.
// Lives in the breadcrumb row rather than inside Guide.tsx's own tight
// sticky corner cell, which only had room for icon-only buttons.
export default function EpgOptions(): React.JSX.Element {
  const sortMode = useGuideSortMode()
  const filterText = useGuideFilterText()

  return (
    <div className="flex items-center gap-2">
      <FilterInput value={filterText} onChange={setGuideFilterText} placeholder="Search" />

      <div className="flex items-center gap-0.5 px-1 py-1 rounded-full glass-panel">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button aria-label="Sort channels" className={iconButtonClass}>
              <ArrowUpDown size={14} />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel>Sort channels by</DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={sortMode}
              onValueChange={(value) => setGuideSortMode(value as GuideSortMode)}
            >
              <DropdownMenuRadioItem value="number">Channel Number</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="alphabetical">A–Z</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="favorites">Favorites First</DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>

        <div className="w-px h-4 bg-outline-variant/60" />

        <Tooltip>
          <TooltipTrigger asChild>
            <button onClick={jumpToNow} aria-label="Jump to Now" className={iconButtonClass}>
              <Clock size={16} />
            </button>
          </TooltipTrigger>
          <TooltipContent side="bottom">Jump to Now</TooltipContent>
        </Tooltip>
      </div>
    </div>
  )
}
