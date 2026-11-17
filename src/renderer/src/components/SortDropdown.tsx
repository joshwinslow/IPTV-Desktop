import { ArrowUpDown } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger
} from '@renderer/components/ui/dropdown-menu'

// Shared five-step sizing for every icon-only button living inside a glass
// pill control (sort dropdowns, the guide's jump-to-now button) — one place
// so every such button scales together instead of drifting.
export const glassPillIconButtonClass =
  'flex items-center justify-center size-7 md:size-7 lg:size-7 xl:size-8 2xl:size-8 rounded-full text-on-surface-variant hover:bg-surface-container-highest hover:text-foreground transition-colors'

export interface SortOption<T extends string> {
  value: T
  label: string
}

// The sort-mode trigger + menu shared by the guide's channel sort
// (EpgOptions.tsx), the categories grid's sort (routes/categories/index.tsx),
// and the Movies/Series A–Z grids (PosterGridPage.tsx).
// Callers own the surrounding glass-panel pill so this can sit either as a
// standalone pill or as one segment of a combined pill (e.g. next to
// EpgOptions' jump-to-now button).
export default function SortDropdown<T extends string>({
  ariaLabel,
  menuLabel,
  value,
  options,
  onChange
}: {
  ariaLabel: string
  menuLabel: string
  value: T
  options: SortOption<T>[]
  onChange: (value: T) => void
}): React.JSX.Element {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button aria-label={ariaLabel} className={glassPillIconButtonClass}>
          <ArrowUpDown className="size-3.5 md:size-3.5 lg:size-4 xl:size-4 2xl:size-4" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>{menuLabel}</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={value} onValueChange={(v) => onChange(v as T)}>
          {options.map((option) => (
            <DropdownMenuRadioItem key={option.value} value={option.value}>
              {option.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
