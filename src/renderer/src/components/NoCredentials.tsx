import { useRouter } from '@tanstack/react-router'
import { Tv } from 'lucide-react'

export default function NoCredentials(): React.JSX.Element {
  const router = useRouter()
  return (
    <div className="flex flex-col items-center justify-center h-full gap-4 p-12 text-center">
      <Tv className="size-10 md:size-11 lg:size-12 xl:size-[52px] 2xl:size-14 text-muted-foreground" />
      <h2 className="text-[20px] md:text-[22px] lg:text-[24px] xl:text-[26px] 2xl:text-[28px] font-semibold text-foreground">
        No source configured
      </h2>
      <p className="text-[13px] md:text-[14px] lg:text-[14px] xl:text-[15px] 2xl:text-[15px] text-on-surface-variant max-w-sm">
        Add your IPTV server URL and credentials to start browsing channels.
      </p>
      <button
        onClick={() => router.navigate({ to: '/settings' })}
        className="mt-2 px-5 md:px-6 lg:px-6 xl:px-7 2xl:px-7 py-2 md:py-2.5 lg:py-2.5 xl:py-3 2xl:py-3 bg-primary text-primary-foreground rounded-full text-[13px] md:text-[14px] lg:text-[14px] xl:text-[15px] 2xl:text-[15px] font-semibold shadow-[inset_0_1px_0_0_rgba(255,255,255,0.3),0_8px_20px_rgba(0,0,0,0.25)] hover:opacity-90 transition-opacity"
      >
        Go to Settings
      </button>
    </div>
  )
}
