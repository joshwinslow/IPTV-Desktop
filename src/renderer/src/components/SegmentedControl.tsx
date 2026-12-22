import { cn } from '@/lib/utils'

/**
 * A row of mutually exclusive choices in a glass pill: the Movies / Series
 * TMDB-vs-provider switch and a title's version picker. Toggle buttons rather
 * than ARIA tabs: each choice changes the URL or the content, not a panel
 * swapped in place.
 */
export default function SegmentedControl<T extends string | number>({
  label,
  options,
  value,
  onChange,
  className
}: {
  /** What the group chooses, for screen readers. */
  label: string
  options: readonly { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
  className?: string
}): React.JSX.Element {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn('flex w-fit items-center gap-0.5 p-1 rounded-full glass-panel', className)}
    >
      {options.map((option) => {
        const active = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => {
              if (!active) onChange(option.value)
            }}
            className={cn(
              'max-w-64 truncate rounded-full px-3 md:px-3 lg:px-3.5 xl:px-3.5 2xl:px-4 py-1 md:py-1 lg:py-1 xl:py-1.5 2xl:py-1.5 text-[12px] md:text-[12px] lg:text-[13px] xl:text-[13px] 2xl:text-[14px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              active
                ? 'bg-primary-fill text-primary-foreground'
                : 'text-on-surface-variant hover:bg-surface-container-highest hover:text-foreground'
            )}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
