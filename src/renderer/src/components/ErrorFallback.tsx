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
      <AlertTriangle size={40} className="text-destructive" />
      <h1 className="text-[20px] font-semibold text-foreground">Something went wrong</h1>
      <p className="max-w-md text-[14px] text-on-surface-variant">
        IPTV Desktop ran into an unexpected error and couldn&apos;t continue. Details were saved
        to a log file — please open it and send it to the developers so this can get fixed.
      </p>
      <div className="flex gap-3">
        <Button onClick={() => window.api.openLogsFolder()} className="gap-2">
          <FolderOpen size={16} />
          Open Log Folder
        </Button>
        <Button variant="outline" onClick={onReset} className="gap-2">
          <RotateCcw size={16} />
          {resetLabel}
        </Button>
      </div>
    </div>
  )
}
