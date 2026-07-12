import { AlertTriangle, FolderOpen, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

interface ErrorFallbackProps {
  onReset: () => void
  resetLabel?: string
  // Route-level errors render inside the already-sized <main> content area,
  // so they should fill that instead of the viewport (which overflows it).
  // Only the top-level boundary outside <Layout> needs viewport sizing.
  fullScreen?: boolean
}

export default function ErrorFallback({
  onReset,
  resetLabel = 'Restart',
  fullScreen = true,
}: ErrorFallbackProps): React.JSX.Element {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-4 bg-background p-8 text-center',
        fullScreen ? 'h-screen w-screen' : 'h-full w-full',
      )}
    >
      <AlertTriangle className="size-9 md:size-9 lg:size-10 xl:size-11 2xl:size-12 text-destructive" />
      <h1 className="text-[18px] md:text-[19px] lg:text-[20px] xl:text-[22px] 2xl:text-[24px] font-semibold text-foreground">
        Something went wrong
      </h1>
      <p className="max-w-md text-[13px] md:text-[14px] lg:text-[14px] xl:text-[15px] 2xl:text-[15px] text-on-surface-variant">
        IPTV Desktop ran into an unexpected error and couldn&apos;t continue. Details were saved
        to a log file — please open it and send it to the developers so this can get fixed.
      </p>
      <div className="flex gap-2.5 md:gap-3 lg:gap-3 xl:gap-3.5 2xl:gap-3.5">
        <Button onClick={() => window.api.openLogsFolder()} className="gap-2">
          <FolderOpen className="size-4 md:size-4 lg:size-4 xl:size-[18px] 2xl:size-5" />
          Open Log Folder
        </Button>
        <Button variant="outline" onClick={onReset} className="gap-2">
          <RotateCcw className="size-4 md:size-4 lg:size-4 xl:size-[18px] 2xl:size-5" />
          {resetLabel}
        </Button>
      </div>
    </div>
  )
}
