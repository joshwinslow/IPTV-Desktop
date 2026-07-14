import { Search, X } from 'lucide-react'

type Props = {
  value: string
  onChange: (value: string) => void
  placeholder?: string
}

// Shared look for every local (no-fetch) filter box — the guide's
// channel/program filter (EpgOptions.tsx) and the categories filter both use
// this, so the two "search-shaped but actually just filter" affordances stay
// visually identical. Sized to match EpgOptions' pill height (h-9: 28px
// buttons + py-1 padding) so the two sit flush together in the breadcrumb row.
export default function FilterInput({
  value,
  onChange,
  placeholder = 'Search'
}: Props): React.JSX.Element {
  return (
    // The glass background/blur lives on this wrapper, not the input — an
    // element with backdrop-filter creates its own stacking context even
    // while position: static, which otherwise put the input's own glass
    // layer ahead of the (DOM-earlier, absolutely positioned) search icon
    // and silently painted over it.
    <div className="relative h-9 w-48 md:w-56 lg:w-64 rounded-full glass-panel focus-within:ring-2 focus-within:ring-ring/50">
      <Search
        size={14}
        className="absolute left-2.5 top-1/2 -translate-y-1/2 text-on-surface-variant pointer-events-none"
      />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-full w-full bg-transparent pl-8 pr-7 text-[12px] md:text-[13px] text-foreground placeholder:text-on-surface-variant outline-none"
      />
      {value && (
        <button
          onClick={() => onChange('')}
          aria-label="Clear filter"
          className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center justify-center w-5 h-5 rounded-full text-on-surface-variant hover:bg-surface-container-highest hover:text-foreground transition-colors"
        >
          <X size={12} />
        </button>
      )}
    </div>
  )
}
