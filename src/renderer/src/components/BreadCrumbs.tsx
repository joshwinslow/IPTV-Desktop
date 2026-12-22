import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbSeparator,
  BreadcrumbPage,
  BreadcrumbList
} from '@/components/ui/breadcrumb'
import { Link, useRouter } from '@tanstack/react-router'
import { previousHref } from '@renderer/lib/navHistory'
import { Fragment } from 'react/jsx-runtime'

export interface Crumb {
  label: string
  /** Route to navigate to when clicked. Omit for the current page (last crumb). */
  to?: string
  /** Params for `to` when it's a dynamic route, e.g. `{ categoryId }`. */
  params?: Record<string, string>
  /** Search params for `to`, e.g. to restore a list page's filter. */
  search?: Record<string, unknown>
}

type Props = {
  crumbs: Crumb[]
  /** Right-aligned slot in the breadcrumb row, e.g. the guide's sort/jump-to-now pill. */
  actions?: React.ReactNode
}

export default function BreadCrumbs({ crumbs, actions }: Props): React.JSX.Element {
  const router = useRouter()

  // A crumb leading to the page the user just came from goes back instead of
  // pushing, so that page reopens where it was scrolled to (a push starts at
  // the top — see scrollToTopSelectors in main.tsx). Modified clicks are left
  // to the Link, which ignores them.
  const goBackIfPrevious = (event: React.MouseEvent, crumb: Crumb): void => {
    if (event.metaKey || event.altKey || event.ctrlKey || event.shiftKey || event.button !== 0) {
      return
    }
    const target = router.buildLocation({
      to: crumb.to,
      params: crumb.params,
      search: crumb.search
    } as Parameters<typeof router.buildLocation>[0]).href
    if (target !== previousHref()) return
    event.preventDefault()
    router.history.back()
  }

  return (
    // Canonical breadcrumb strip spacing for every route — keep it here (not
    // per-route) so the crumbs sit at the same spot on all pages. The inner
    // row has a FIXED height (h-10), not a min-height: the sort pill in the
    // actions slot is p-1 around a size-8 button at xl+ (= 40px), taller than
    // the 36px filter box, so with min-h-9 the row grew to 40px on pages with
    // that pill and the crumb text, centered in it, sat 2px lower than on
    // pages without actions. h-10 fits the tallest action at every breakpoint.
    <div className="px-6 md:px-7 lg:px-8 xl:px-8 2xl:px-8 pt-4 mb-4 flex-shrink-0">
      <div className="flex items-center justify-between gap-4 h-10">
        <Breadcrumb>
          <BreadcrumbList className="text-[12px] md:text-[13px] lg:text-[13px] xl:text-[14px] 2xl:text-[14px] text-on-surface-variant">
            {crumbs.map((crumb, index) => {
              const isLast = index === crumbs.length - 1
              return (
                <Fragment key={`${crumb.label}-${index}`}>
                  <BreadcrumbItem>
                    {isLast ? (
                      <BreadcrumbPage className="text-primary font-semibold">
                        {crumb.label}
                      </BreadcrumbPage>
                    ) : crumb.to ? (
                      <BreadcrumbLink asChild>
                        <Link
                          to={crumb.to}
                          params={crumb.params}
                          search={crumb.search}
                          onClick={(event) => goBackIfPrevious(event, crumb)}
                        >
                          {crumb.label}
                        </Link>
                      </BreadcrumbLink>
                    ) : (
                      // Non-clickable middle crumb (a grouping with no index
                      // page, e.g. "Channel Lists") — plain muted label.
                      <span>{crumb.label}</span>
                    )}
                  </BreadcrumbItem>
                  {!isLast && <BreadcrumbSeparator className="text-outline" />}
                </Fragment>
              )
            })}
          </BreadcrumbList>
        </Breadcrumb>
        {actions}
      </div>
    </div>
  )
}
