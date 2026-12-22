import SegmentedControl from '@renderer/components/SegmentedControl'

export type VodTab = 'tmdb' | 'provider'

const TABS: { value: VodTab; label: string }[] = [
  { value: 'tmdb', label: 'TMDB' },
  { value: 'provider', label: 'Your provider' }
]

/** The Movies / Series switch between TMDB categories and the provider's own
    page, in the breadcrumb row. Each choice is a `?tab=` URL change. */
export default function VodTabs({
  value,
  onChange
}: {
  value: VodTab
  onChange: (tab: VodTab) => void
}): React.JSX.Element {
  return (
    <SegmentedControl label="Categories from" options={TABS} value={value} onChange={onChange} />
  )
}
