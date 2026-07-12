import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbSeparator,
  BreadcrumbPage,
  BreadcrumbList,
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
}

export default function BreadCrumbs({ crumbs }: Props): React.JSX.Element {
  return (
    <Breadcrumb>
      <BreadcrumbList className="text-[12px] md:text-[13px] lg:text-[13px] xl:text-[14px] 2xl:text-[14px] text-on-surface-variant">
        {crumbs.map((crumb, index) => {
          const isLast = index === crumbs.length - 1
          return (
            <Fragment key={`${crumb.label}-${index}`}>
              <BreadcrumbItem>
                {isLast || !crumb.to ? (
                  <BreadcrumbPage className="text-primary font-semibold">
                    {crumb.label}
                  </BreadcrumbPage>
                ) : (
                  <BreadcrumbLink asChild>
                    <Link to={crumb.to}>{crumb.label}</Link>
                  </BreadcrumbLink>
                )}
              </BreadcrumbItem>
              {!isLast && <BreadcrumbSeparator className="text-outline" />}
            </Fragment>
          )
        })}
      </BreadcrumbList>
    </Breadcrumb>
  )
}
