import PageLayout from '@renderer/components/PageLayout'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import {
  Eraser,
  Info,
  Monitor,
  MonitorPlay,
  Moon,
  Pencil,
  Plus,
  Server,
  Sun,
  SunMoon,
  Trash2
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import type { UpdateState } from '@renderer/lib/updateState'
import { Button } from '@/components/ui/button'
import {
  RELEASES_URL,
  checkForUpdates,
  installUpdate,
  useUpdateState
} from '@renderer/lib/updateState'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import SourceEditorDialog from '@renderer/components/SourceEditorDialog'
import TmdbSettingsCard from '@renderer/components/TmdbSettingsCard'
import type { SourceFormValues } from '@renderer/components/SourceForm'
import { getLiveBufferSeconds, setLiveBufferSeconds } from '@renderer/lib/playerSettings'
import {
  addSource,
  clearSourceData,
  deleteSource,
  sourceDisplayName,
  updateSource,
  useActiveSource,
  useSources,
  type XtreamSource
} from '@renderer/lib/sources'
import { setThemePreference, useThemePreference, type ThemePreference } from '@renderer/lib/theme'

const THEME_OPTIONS: { value: ThemePreference; label: string; icon: React.ReactNode }[] = [
  {
    value: 'light',
    label: 'Light',
    icon: <Sun className="size-3.5 md:size-4 lg:size-4 xl:size-[18px] 2xl:size-[18px]" />
  },
  {
    value: 'dark',
    label: 'Dark',
    icon: <Moon className="size-3.5 md:size-4 lg:size-4 xl:size-[18px] 2xl:size-[18px]" />
  },
  {
    value: 'system',
    label: 'System',
    icon: <Monitor className="size-3.5 md:size-4 lg:size-4 xl:size-[18px] 2xl:size-[18px]" />
  }
]

export const Route = createFileRoute('/settings')({
  component: SettingsPage
})

function updateStatusText(state: UpdateState): string {
  switch (state.status) {
    case 'unsupported':
      return 'This build doesn\u2019t update itself. Download new versions from GitHub.'
    case 'checking':
      return 'Checking for updates\u2026'
    case 'downloading':
      return `Downloading version ${state.version}\u2026`
    case 'ready':
      return `Version ${state.version} is ready. It installs when you restart.`
    case 'error':
      // The raw error (often a full HTTP response) is in the log file, not for users.
      return 'Couldn\u2019t check for updates. Try again later, or download the latest version from GitHub.'
    case 'idle':
      return state.checkedAt ? 'You\u2019re up to date.' : 'Updates download automatically.'
  }
}

type EditorState = { mode: 'add' } | { mode: 'edit'; source: XtreamSource }

function SettingsPage(): React.JSX.Element {
  const router = useRouter()
  const sources = useSources()
  const activeSource = useActiveSource()
  const [liveBuffer, setLiveBuffer] = useState(getLiveBufferSeconds)
  const themePreference = useThemePreference()
  const updateState = useUpdateState()

  const [editorState, setEditorState] = useState<EditorState | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<XtreamSource | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [clearTarget, setClearTarget] = useState<XtreamSource | null>(null)

  const handleEditorSubmit = async (values: SourceFormValues): Promise<void> => {
    if (!editorState) return
    if (editorState.mode === 'add') {
      await addSource(values)
    } else {
      await updateSource(editorState.source.id, values)
      // The active source's credentials may have changed - route loaders
      // cached the old ones, so drop them.
      if (editorState.source.id === activeSource?.id) router.invalidate()
    }
  }

  const confirmClear = (): void => {
    if (!clearTarget) return
    clearSourceData(clearTarget.id)
    setClearTarget(null)
  }

  const confirmDelete = async (): Promise<void> => {
    if (!deleteTarget) return
    setDeleting(true)
    setDeleteError(null)
    try {
      await deleteSource(deleteTarget.id)
      router.invalidate()
      setDeleteTarget(null)
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Unable to delete source')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <PageLayout crumbs={[{ label: 'Home', to: '/' }, { label: 'Settings' }]}>
      <div>
        <div className="max-w-2xl mx-auto">
          <div className="mb-10">
            <h2 className="text-[20px] md:text-[22px] lg:text-[24px] xl:text-[26px] 2xl:text-[28px] font-semibold leading-8 tracking-tight text-foreground mb-2">
              Application Settings
            </h2>
            <p className="text-[13px] md:text-[14px] lg:text-[14px] xl:text-[15px] 2xl:text-[15px] text-on-surface-variant">
              Manage your connection sources and application preferences.
            </p>
          </div>

          {/* Sources card */}
          <div className="glass-panel rounded-2xl overflow-hidden">
            {/* Card header */}
            <div className="px-5 md:px-6 lg:px-6 xl:px-7 2xl:px-7 py-4 md:py-4.5 lg:py-5 xl:py-5 2xl:py-5 border-b border-outline-variant">
              <div className="flex items-center gap-2.5 md:gap-3 lg:gap-3 xl:gap-3.5 2xl:gap-3.5">
                <Server className="size-[18px] md:size-5 lg:size-5 xl:size-[22px] 2xl:size-6 text-primary" />
                <h2 className="text-[16px] md:text-[17px] lg:text-[18px] xl:text-[19px] 2xl:text-[20px] font-semibold tracking-tight text-foreground">
                  Sources
                </h2>
              </div>
              <p className="mt-1 text-[12px] md:text-[13px] lg:text-[13px] xl:text-[14px] 2xl:text-[14px] text-on-surface-variant">
                Manage your provider accounts. Favorites and channel lists are kept separately per
                source.
              </p>
            </div>

            <div className="divide-y divide-outline-variant">
              {sources.map((source) => (
                <div
                  key={source.id}
                  className="flex items-center gap-3 md:gap-4 lg:gap-4 xl:gap-4 2xl:gap-4 px-5 md:px-6 lg:px-6 xl:px-7 2xl:px-7 py-3.5 md:py-4 lg:py-4 xl:py-4 2xl:py-4"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-[13px] md:text-[14px] lg:text-[14px] xl:text-[15px] 2xl:text-[15px] font-semibold text-foreground truncate">
                        {sourceDisplayName(source)}
                      </p>
                      {source.id === activeSource?.id && (
                        <Badge className="flex-shrink-0">Active</Badge>
                      )}
                    </div>
                    <p className="mt-0.5 text-[12px] md:text-[12px] lg:text-[13px] xl:text-[13px] 2xl:text-[13px] text-on-surface-variant truncate">
                      {source.baseUrl} · {source.username}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    <button
                      onClick={() => setEditorState({ mode: 'edit', source })}
                      aria-label={`Edit ${sourceDisplayName(source)}`}
                      className="p-2 rounded-md hover:bg-surface-container-high text-on-surface-variant hover:text-foreground transition-colors"
                    >
                      <Pencil className="size-3.5 md:size-4 lg:size-4 xl:size-4 2xl:size-4" />
                    </button>
                    <button
                      onClick={() => setClearTarget(source)}
                      aria-label={`Clear cache for ${sourceDisplayName(source)}`}
                      className="p-2 rounded-md hover:bg-surface-container-high text-on-surface-variant hover:text-destructive transition-colors"
                    >
                      <Eraser className="size-3.5 md:size-4 lg:size-4 xl:size-4 2xl:size-4" />
                    </button>
                    <button
                      onClick={() => {
                        setDeleteTarget(source)
                        setDeleteError(null)
                      }}
                      aria-label={`Delete ${sourceDisplayName(source)}`}
                      className="p-2 rounded-md hover:bg-surface-container-high text-on-surface-variant hover:text-destructive transition-colors"
                    >
                      <Trash2 className="size-3.5 md:size-4 lg:size-4 xl:size-4 2xl:size-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <div className="px-5 md:px-6 lg:px-6 xl:px-7 2xl:px-7 py-4 border-t border-outline-variant">
              <Button
                variant="outline"
                onClick={() => setEditorState({ mode: 'add' })}
                className="gap-2 rounded-full"
              >
                <Plus className="size-3.5 md:size-4 lg:size-4 xl:size-[18px] 2xl:size-5" />
                Add Source
              </Button>
            </div>
          </div>

          {/* Playback card */}
          <div className="mt-8 glass-panel rounded-2xl overflow-hidden">
            <div className="px-5 md:px-6 lg:px-6 xl:px-7 2xl:px-7 py-4 md:py-4.5 lg:py-5 xl:py-5 2xl:py-5 border-b border-outline-variant">
              <div className="flex items-center gap-2.5 md:gap-3 lg:gap-3 xl:gap-3.5 2xl:gap-3.5">
                <MonitorPlay className="size-[18px] md:size-5 lg:size-5 xl:size-[22px] 2xl:size-6 text-primary" />
                <h2 className="text-[16px] md:text-[17px] lg:text-[18px] xl:text-[19px] 2xl:text-[20px] font-semibold tracking-tight text-foreground">
                  Playback
                </h2>
              </div>
              <p className="mt-1 text-[12px] md:text-[13px] lg:text-[13px] xl:text-[14px] 2xl:text-[14px] text-on-surface-variant">
                Tune live stream buffering for smoother playback.
              </p>
            </div>

            <div className="p-6 md:p-7 lg:p-8 xl:p-8 2xl:p-8">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="live_buffer"
                  className="block text-[11px] md:text-[12px] lg:text-[12px] xl:text-[12px] 2xl:text-[13px] font-bold tracking-[0.05em] uppercase text-on-surface-variant"
                >
                  Live Buffer
                </label>
                <span className="text-[12px] md:text-[13px] lg:text-[13px] xl:text-[14px] 2xl:text-[14px] font-semibold text-foreground tabular-nums">
                  {liveBuffer}s
                </span>
              </div>
              <input
                id="live_buffer"
                type="range"
                min={5}
                max={60}
                step={5}
                value={liveBuffer}
                onChange={(e) => {
                  const seconds = Number(e.target.value)
                  setLiveBuffer(seconds)
                  setLiveBufferSeconds(seconds)
                }}
                className="mt-3 w-full accent-primary cursor-pointer"
              />
              <div className="mt-1 flex justify-between text-[11px] md:text-[12px] lg:text-[12px] xl:text-[12px] 2xl:text-[13px] text-on-surface-variant">
                <span>5s</span>
                <span>60s</span>
              </div>
              <p className="mt-4 text-[12px] md:text-[13px] lg:text-[13px] xl:text-[14px] 2xl:text-[14px] text-on-surface-variant">
                A larger buffer smooths out network hiccups, but playback runs further behind live.
                Takes effect the next time a stream starts.
              </p>
            </div>
          </div>

          {/* Appearance card */}
          <div className="mt-8 glass-panel rounded-2xl overflow-hidden">
            <div className="px-5 md:px-6 lg:px-6 xl:px-7 2xl:px-7 py-4 md:py-4.5 lg:py-5 xl:py-5 2xl:py-5 border-b border-outline-variant">
              <div className="flex items-center gap-2.5 md:gap-3 lg:gap-3 xl:gap-3.5 2xl:gap-3.5">
                <SunMoon className="size-[18px] md:size-5 lg:size-5 xl:size-[22px] 2xl:size-6 text-primary" />
                <h2 className="text-[16px] md:text-[17px] lg:text-[18px] xl:text-[19px] 2xl:text-[20px] font-semibold tracking-tight text-foreground">
                  Appearance
                </h2>
              </div>
              <p className="mt-1 text-[12px] md:text-[13px] lg:text-[13px] xl:text-[14px] 2xl:text-[14px] text-on-surface-variant">
                Choose a light or dark look, or follow your device.
              </p>
            </div>

            <div className="p-6 md:p-7 lg:p-8 xl:p-8 2xl:p-8">
              <div className="flex items-center justify-between gap-4">
                <span className="block text-[11px] md:text-[12px] lg:text-[12px] xl:text-[12px] 2xl:text-[13px] font-bold tracking-[0.05em] uppercase text-on-surface-variant">
                  Theme
                </span>
                <div
                  role="radiogroup"
                  aria-label="Theme"
                  className="flex gap-1 p-1 rounded-full border border-outline-variant"
                >
                  {THEME_OPTIONS.map((option, index) => (
                    <button
                      key={option.value}
                      role="radio"
                      aria-checked={themePreference === option.value}
                      tabIndex={themePreference === option.value ? 0 : -1}
                      onClick={() => setThemePreference(option.value)}
                      onKeyDown={(e) => {
                        const step =
                          e.key === 'ArrowRight' || e.key === 'ArrowDown'
                            ? 1
                            : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
                              ? -1
                              : 0
                        if (!step) return
                        e.preventDefault()
                        const next =
                          THEME_OPTIONS[
                            (index + step + THEME_OPTIONS.length) % THEME_OPTIONS.length
                          ]
                        setThemePreference(next.value)
                        ;(
                          e.currentTarget.parentElement?.children[THEME_OPTIONS.indexOf(next)] as
                            HTMLElement | undefined
                        )?.focus()
                      }}
                      className={cn(
                        'flex items-center gap-1.5 md:gap-2 lg:gap-2 xl:gap-2 2xl:gap-2 px-3 md:px-3.5 lg:px-4 xl:px-4 2xl:px-4 py-1.5 md:py-1.5 lg:py-2 xl:py-2 2xl:py-2 rounded-full text-[12px] md:text-[13px] lg:text-[13px] xl:text-[14px] 2xl:text-[14px] font-medium transition-colors',
                        themePreference === option.value
                          ? 'text-primary-ink bg-primary/12 font-semibold shadow-[inset_0_1px_0_0_var(--glass-highlight)]'
                          : 'text-on-surface-variant hover:bg-surface-container-high'
                      )}
                    >
                      {option.icon}
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>
              <p className="mt-4 text-[12px] md:text-[13px] lg:text-[13px] xl:text-[14px] 2xl:text-[14px] text-on-surface-variant">
                System matches your OS appearance and updates automatically when it changes.
              </p>
            </div>
          </div>

          <TmdbSettingsCard />

          {/* About card */}
          <div className="mt-8 glass-panel rounded-2xl overflow-hidden">
            <div className="px-5 md:px-6 lg:px-6 xl:px-7 2xl:px-7 py-4 md:py-4.5 lg:py-5 xl:py-5 2xl:py-5 border-b border-outline-variant">
              <div className="flex items-center gap-2.5 md:gap-3 lg:gap-3 xl:gap-3.5 2xl:gap-3.5">
                <Info className="size-[18px] md:size-5 lg:size-5 xl:size-[22px] 2xl:size-6 text-primary" />
                <h2 className="text-[16px] md:text-[17px] lg:text-[18px] xl:text-[19px] 2xl:text-[20px] font-semibold tracking-tight text-foreground">
                  About
                </h2>
              </div>
            </div>

            <div className="p-6 md:p-7 lg:p-8 xl:p-8 2xl:p-8">
              <div className="flex items-center justify-between gap-4">
                <span className="block text-[11px] md:text-[12px] lg:text-[12px] xl:text-[12px] 2xl:text-[13px] font-bold tracking-[0.05em] uppercase text-on-surface-variant">
                  Version
                </span>
                <span className="text-[12px] md:text-[13px] lg:text-[13px] xl:text-[14px] 2xl:text-[14px] font-semibold text-foreground tabular-nums select-text">
                  {window.api.appVersion}
                </span>
              </div>
              <div className="mt-5 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p
                    role="status"
                    className="text-[12px] md:text-[13px] lg:text-[13px] xl:text-[14px] 2xl:text-[14px] text-on-surface-variant"
                  >
                    {updateStatusText(updateState)}
                  </p>
                  {updateState.status === 'downloading' && (
                    <div
                      role="progressbar"
                      aria-label="Update download progress"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={updateState.percent}
                      className="mt-2 h-1.5 w-48 rounded-full bg-surface-container-high overflow-hidden"
                    >
                      <div
                        className="h-full bg-primary transition-[width]"
                        style={{ width: `${updateState.percent}%` }}
                      />
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  {updateState.status === 'unsupported' ? (
                    <Button variant="outline" asChild className="rounded-full">
                      <a href={RELEASES_URL} target="_blank" rel="noreferrer">
                        Download from GitHub
                      </a>
                    </Button>
                  ) : updateState.status === 'ready' ? (
                    <Button onClick={installUpdate} className="rounded-full">
                      Restart to update
                    </Button>
                  ) : (
                    <Button
                      variant="outline"
                      onClick={checkForUpdates}
                      disabled={
                        updateState.status === 'checking' || updateState.status === 'downloading'
                      }
                      className="rounded-full"
                    >
                      Check for updates
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <SourceEditorDialog
        open={editorState !== null}
        onOpenChange={(open) => {
          if (!open) setEditorState(null)
        }}
        title={editorState?.mode === 'edit' ? 'Edit Source' : 'Add Source'}
        submitLabel={editorState?.mode === 'edit' ? 'Save' : 'Add'}
        initialValues={
          editorState?.mode === 'edit'
            ? {
                name: editorState.source.name,
                baseUrl: editorState.source.baseUrl,
                username: editorState.source.username,
                password: editorState.source.password
              }
            : undefined
        }
        onSubmit={handleEditorSubmit}
      />

      <Dialog
        open={clearTarget !== null}
        onOpenChange={(open) => {
          if (!open) setClearTarget(null)
        }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>
              Clear cache for {clearTarget ? sourceDisplayName(clearTarget) : 'source'}?
            </DialogTitle>
            <DialogDescription>
              This clears its favorites, favorite categories, and channel lists. The source itself
              stays configured. This can&apos;t be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setClearTarget(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={confirmClear}>
              Clear cache
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null)
        }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>
              Delete {deleteTarget ? sourceDisplayName(deleteTarget) : 'source'}?
            </DialogTitle>
            <DialogDescription>
              This also deletes its favorites, favorite categories, and channel lists. This
              can&apos;t be undone.
            </DialogDescription>
          </DialogHeader>
          {deleteError && (
            <p role="alert" className="text-[12px] text-destructive">
              {deleteError}
            </p>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)} disabled={deleting}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={confirmDelete} disabled={deleting}>
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageLayout>
  )
}
