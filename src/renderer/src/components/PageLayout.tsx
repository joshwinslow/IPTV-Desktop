import BreadCrumbs, { type Crumb } from '@renderer/components/BreadCrumbs'
import { pageBodyPaddingClass } from '@renderer/lib/uiClasses'
import { cn } from '@renderer/lib/utils'
import { useEffect, type Ref } from 'react'

type Props = {
  crumbs: Crumb[]
  /** Right-aligned slot in the breadcrumb row (filter box, guide options…). */
  actions?: React.ReactNode
  /**
   * `scroll` (default): padded body that scrolls on its own — Home, Settings,
   * grids, detail pages.
   * `fill`: unpadded flex column that takes the remaining height and does not
   * scroll itself — guides and empty states, which manage their own layout.
   */
  body?: 'scroll' | 'fill'
  /** Extra classes for the body, e.g. padding for a fill body. */
  bodyClassName?: string
  /** Ref to the scrolling body (`scroll` only), for scroll-to-top / virtualizers. */
  scrollRef?: Ref<HTMLDivElement>
  children: React.ReactNode
}

/**
 * The one page shell every route renders into: a pinned breadcrumb strip on top
 * and a body below. The shell owns the viewport height and only the body
 * scrolls, so the breadcrumbs sit at the same spot on every page — pages used
 * to pick their own structure, and the ones that scrolled the whole `<main>`
 * (Home, Settings) carried the crumbs away with the content.
 */
export default function PageLayout({
  crumbs,
  actions,
  body = 'scroll',
  bodyClassName,
  scrollRef,
  children
}: Props): React.JSX.Element {
  // The current page is the last crumb: it names the window and gives screen
  // readers the page's h1 (most pages have no visible top-level heading).
  const pageTitle = crumbs[crumbs.length - 1]?.label
  useEffect(() => {
    if (pageTitle) document.title = `${pageTitle} – IPTV Desktop`
  }, [pageTitle])

  return (
    <div className="h-full flex flex-col">
      {pageTitle && <h1 className="sr-only">{pageTitle}</h1>}
      <BreadCrumbs crumbs={crumbs} actions={actions} />
      {body === 'scroll' ? (
        <div
          ref={scrollRef}
          // Matched by the router's scrollToTopSelectors (main.tsx).
          data-page-body
          // Stable gutter: a classic scrollbar appearing on one page must not
          // narrow the content area and shift it relative to the others.
          className={cn(
            'flex-1 min-h-0 overflow-y-auto overflow-x-hidden [scrollbar-gutter:stable]',
            pageBodyPaddingClass,
            bodyClassName
          )}
        >
          {children}
        </div>
      ) : (
        <div className={cn('flex-1 min-h-0 flex flex-col', bodyClassName)}>{children}</div>
      )}
    </div>
  )
}
