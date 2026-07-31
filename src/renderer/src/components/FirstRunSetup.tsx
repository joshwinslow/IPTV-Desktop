import { useRouter } from '@tanstack/react-router'
import { Tv } from 'lucide-react'
import SourceForm, { type SourceFormValues } from '@renderer/components/SourceForm'
import { addSource } from '@renderer/lib/sources'

/**
 * Replaces the whole app shell (no sidebar, no nav) whenever zero sources are
 * configured — first launch, or after deleting the last one in Settings.
 * Blocking by design: there is nothing else in the app to show yet.
 */
export default function FirstRunSetup(): React.JSX.Element {
  const router = useRouter()

  const handleSubmit = async (values: SourceFormValues): Promise<void> => {
    await addSource(values)
    router.navigate({ to: '/categories' })
  }

  return (
    <div className="flex-1 min-h-0 flex items-center justify-center overflow-auto p-6">
      <div className="w-full max-w-sm md:max-w-sm lg:max-w-md xl:max-w-md 2xl:max-w-md glass-panel rounded-2xl p-6 md:p-7 lg:p-8 xl:p-8 2xl:p-8">
        <div className="flex flex-col items-center text-center mb-6 md:mb-7 lg:mb-8 xl:mb-8 2xl:mb-8">
          <div className="flex items-center justify-center size-12 md:size-[52px] lg:size-14 xl:size-[60px] 2xl:size-16 rounded-2xl bg-primary/12 mb-4">
            <Tv className="size-6 md:size-[26px] lg:size-7 xl:size-[30px] 2xl:size-8 text-primary" />
          </div>
          <h1 className="text-[20px] md:text-[22px] lg:text-[24px] xl:text-[26px] 2xl:text-[28px] font-semibold tracking-tight text-foreground">
            Welcome to IPTV Desktop
          </h1>
          <p className="mt-2 text-[13px] md:text-[14px] lg:text-[14px] xl:text-[15px] 2xl:text-[15px] text-on-surface-variant max-w-[280px] md:max-w-[300px] lg:max-w-xs xl:max-w-xs 2xl:max-w-xs">
            Connect your Xtream provider to start watching.
          </p>
        </div>

        <SourceForm
          onSubmit={handleSubmit}
          footer={({ submitting }) => (
            <button
              type="submit"
              disabled={submitting}
              className="w-full mt-2 px-5 md:px-6 lg:px-6 xl:px-7 2xl:px-7 py-2 md:py-2.5 lg:py-2.5 xl:py-3 2xl:py-3 bg-primary text-primary-foreground rounded-full text-[13px] md:text-[14px] lg:text-[14px] xl:text-[15px] 2xl:text-[15px] font-semibold shadow-[inset_0_1px_0_0_rgba(255,255,255,0.3),0_8px_20px_rgba(0,0,0,0.25)] hover:opacity-90 disabled:opacity-60 disabled:pointer-events-none transition-opacity"
            >
              {submitting ? 'Connecting…' : 'Connect'}
            </button>
          )}
        />
      </div>
    </div>
  )
}
