import { Link, type LinkProps } from '@tanstack/react-router'
import type { LucideIcon } from 'lucide-react'
import { primaryCtaClass } from '@renderer/lib/uiClasses'

type Props = {
  icon: LucideIcon
  title: React.ReactNode
  body: React.ReactNode
  cta: { to: LinkProps['to']; label: string }
}

/** Centered icon + heading + hint + one CTA, for a page with nothing to show yet. */
export default function EmptyState({ icon: Icon, title, body, cta }: Props): React.JSX.Element {
  return (
    <div className="flex flex-col items-center justify-center flex-1 gap-4 p-12 text-center">
      <Icon className="size-10 md:size-11 lg:size-12 xl:size-[52px] 2xl:size-14 text-muted-foreground" />
      <h2 className="text-[20px] md:text-[22px] lg:text-[24px] xl:text-[26px] 2xl:text-[28px] font-semibold text-foreground">
        {title}
      </h2>
      <p className="text-[13px] md:text-[14px] lg:text-[14px] xl:text-[15px] 2xl:text-[15px] text-on-surface-variant max-w-sm">
        {body}
      </p>
      <Link to={cta.to} className={`mt-2 ${primaryCtaClass}`}>
        {cta.label}
      </Link>
    </div>
  )
}
