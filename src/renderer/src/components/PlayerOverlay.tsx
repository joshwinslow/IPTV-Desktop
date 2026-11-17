import { RotateCw, X } from 'lucide-react'

// Overlays shared by the live and VOD players. All of them sit on the black
// video scrim, so they use theme-invariant white-on-black styling rather than
// .glass-panel (except the close button, which floats like the control bar).

const MESSAGE_TEXT =
  'text-[14px] md:text-[15px] lg:text-[16px] xl:text-[17px] 2xl:text-[18px] text-white/80'

/** Non-blocking "Loading…" / "Reconnecting…" scrim. */
export function PlayerStatusOverlay({
  children
}: {
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <div
      role="status"
      aria-live="polite"
      className="absolute inset-0 flex items-center justify-center bg-black/80 px-8 text-center pointer-events-none"
    >
      <p className={`${MESSAGE_TEXT} motion-safe:animate-pulse`}>{children}</p>
    </div>
  )
}

type ErrorOverlayProps = {
  message: string
  retryLabel: string
  onRetry: () => void
  /** Extra line between the message and the button (e.g. a retry countdown). */
  detail?: React.ReactNode
}

export function PlayerErrorOverlay({
  message,
  retryLabel,
  onRetry,
  detail
}: ErrorOverlayProps): React.JSX.Element {
  return (
    <div
      role="status"
      aria-live="polite"
      className="absolute inset-0 flex flex-col items-center justify-center gap-3 md:gap-3 lg:gap-3.5 xl:gap-4 2xl:gap-4 bg-black/80 px-8 text-center"
    >
      <p className={MESSAGE_TEXT}>{message}</p>
      {detail}
      {/* Theme-invariant white-on-scrim styling, not .glass-panel: this
          sits on the black video scrim, where panel glass would render a
          mid-grey pill with dark ink in light mode (see DESIGN.md's video
          scrim exception). */}
      <button
        onClick={onRetry}
        className="mt-1 inline-flex items-center gap-1.5 md:gap-2 lg:gap-2 xl:gap-2.5 2xl:gap-2.5 rounded-full border border-white/20 bg-white/10 px-4 py-2 md:px-4 md:py-2.5 lg:px-5 lg:py-2.5 xl:px-5 xl:py-3 2xl:px-6 2xl:py-3 text-[13px] md:text-[14px] lg:text-[15px] xl:text-[15px] 2xl:text-[16px] text-white/90 transition-colors hover:bg-white/20 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
      >
        <RotateCw className="size-3.5 md:size-4 lg:size-[17px] xl:size-[18px] 2xl:size-5" />
        {retryLabel}
      </button>
    </div>
  )
}

/** Floating glass close button, fading with the controls. */
export function PlayerCloseButton({
  onClose,
  uiVisibility
}: {
  onClose?: () => void
  uiVisibility: string
}): React.JSX.Element {
  return (
    <button
      onClick={onClose}
      aria-label="Close player"
      className={`absolute top-3 right-3 z-20 p-2.5 md:p-2.5 lg:p-3 xl:p-3 2xl:p-3.5 rounded-full glass-panel text-on-surface-variant hover:text-foreground ${uiVisibility}`}
    >
      <X className="size-4 md:size-[17px] lg:size-[18px] xl:size-[19px] 2xl:size-5" />
    </button>
  )
}

/** Positions the Apple Music-style control bar, confined to the player's box. */
export function PlayerControlsDock({
  uiVisibility,
  children
}: {
  uiVisibility: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <div
      className={`absolute bottom-4 left-1/2 -translate-x-1/2 z-10 w-[min(680px,calc(100%-2rem))] md:w-[min(760px,calc(100%-2rem))] lg:w-[min(840px,calc(100%-2rem))] xl:w-[min(900px,calc(100%-2rem))] 2xl:w-[min(960px,calc(100%-2rem))] ${uiVisibility}`}
    >
      {children}
    </div>
  )
}
