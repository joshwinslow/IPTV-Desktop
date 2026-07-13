import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbSeparator,
  BreadcrumbPage,
  BreadcrumbList
} from '@/components/ui/breadcrumb'
import { Link } from '@tanstack/react-router'
import { Fragment } from 'react/jsx-runtime'

export interface Crumb {
  label: string
  /** Route to navigate to when clicked. Omit for the current page (last crumb). */
  to?: string
}

type Props = {
  crumbs: Crumb[]
  /** Right-aligned slot in the breadcrumb row, e.g. the guide's sort/jump-to-now pill. */
  actions?: React.ReactNode
}

export default function BreadCrumbs({ crumbs, actions }: Props): React.JSX.Element {
  return (
    // Canonical breadcrumb strip spacing for every route — keep it here (not
    // per-route) so the crumbs sit at the same spot on all pages.
    <div className="px-6 md:px-7 lg:px-8 xl:px-8 2xl:px-8 pt-4 mb-4 flex-shrink-0 flex items-center justify-between gap-4">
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
                      <Link to={crumb.to}>{crumb.label}</Link>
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
  )
}
