import { useCallback, useEffect, useRef, useState } from 'react'

// The interaction shell both players share — live (StreamPlayer) and VOD
// (VodPlayer): auto-hiding controls, click / double-click on the video,
// container fullscreen, and the base keyboard shortcuts. Playback itself
// (hls.js vs progressive, proxy fallback, seeking) stays in each player.

type Options = {
  video: HTMLVideoElement | null
  playing: boolean
  error: string | null
  /** Pointer-idle time before the controls fade while playing. */
  hideDelayMs: number
}

export type PlayerChrome = {
  containerRef: React.RefObject<HTMLDivElement | null>
  /** Controls showing: recently woken, or forced by pause / error / open menu. */
  controlsVisible: boolean
  /** Opacity + pointer-events classes for overlays that fade with the controls. */
  uiVisibility: string
  wake: () => void
  setMenuOpen: (open: boolean) => void
  onVideoClick: () => void
  toggleFullscreen: () => void
  /** Space/k play-pause, m mute, f fullscreen. Returns true when it handled the key. */
  onBaseKeyDown: (e: React.KeyboardEvent) => boolean
}

function togglePlay(video: HTMLVideoElement | null): void {
  if (!video) return
  if (video.paused) video.play().catch(() => {})
  else video.pause()
}

export function usePlayerChrome({ video, playing, error, hideDelayMs }: Options): PlayerChrome {
  const containerRef = useRef<HTMLDivElement>(null)

  // ── Controls visibility ─────────────────────────────────────────────────
  // The glass UI (bottom bar + close button) fades after pointer idle while
  // playing, and stays up whenever paused or errored.
  const [controlsVisible, setControlsVisible] = useState(true)
  // The bar's quality/audio menu holds the controls visible while open —
  // reading a menu involves no mouse movement, which would otherwise fade it.
  const [menuOpen, setMenuOpen] = useState(false)
  // Keyboard focus on one of the bar's own controls also holds it up: a Tab
  // stop that fades out from under the user is unreachable.
  const [focusInside, setFocusInside] = useState(false)
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const scheduleHide = useCallback(() => {
    if (hideTimer.current) clearTimeout(hideTimer.current)
    hideTimer.current = setTimeout(() => setControlsVisible(false), hideDelayMs)
  }, [hideDelayMs])

  const wake = useCallback(() => {
    setControlsVisible(true)
    scheduleHide()
  }, [scheduleHide])

  // Keyboard users never move the pointer: wake on key presses and on focus
  // arriving at a control, and hold while focus stays on one.
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const onFocusIn = (e: FocusEvent): void => {
      if (e.target === el) return
      setFocusInside(true)
      wake()
    }
    const onFocusOut = (e: FocusEvent): void => {
      if (!el.contains(e.relatedTarget as Node | null)) setFocusInside(false)
    }
    el.addEventListener('focusin', onFocusIn)
    el.addEventListener('focusout', onFocusOut)
    el.addEventListener('keydown', wake)
    return () => {
      el.removeEventListener('focusin', onFocusIn)
      el.removeEventListener('focusout', onFocusOut)
      el.removeEventListener('keydown', wake)
    }
  }, [wake])

  // Only manages the fade-out timer here — forcing controls visible while
  // paused/errored/menu-open is handled at render time below (see
  // `effectivelyVisible`) instead of a synchronous setState in this effect,
  // so a pause doesn't need an extra render just to flip controlsVisible.
  useEffect(() => {
    if (playing && !error && !menuOpen) {
      scheduleHide()
    } else if (hideTimer.current) {
      clearTimeout(hideTimer.current)
    }
    return () => {
      if (hideTimer.current) clearTimeout(hideTimer.current)
    }
  }, [playing, error, menuOpen, scheduleHide])

  // Single click toggles play/pause, debounced so it doesn't also fire on the
  // first half of a double click; double click toggles fullscreen (on the
  // container, so the glass overlays keep rendering in fullscreen).
  const clickTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const onVideoClick = useCallback(() => {
    if (clickTimer.current) {
      clearTimeout(clickTimer.current)
      clickTimer.current = null
      return
    }
    clickTimer.current = setTimeout(() => {
      clickTimer.current = null
      togglePlay(video)
    }, 250)
  }, [video])

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    else containerRef.current?.requestFullscreen().catch(() => {})
  }, [])

  const onBaseKeyDown = useCallback(
    (e: React.KeyboardEvent): boolean => {
      // Don't double-handle keys meant for the bar's own controls
      const tag = (e.target as HTMLElement).tagName
      if (tag === 'BUTTON' || tag === 'INPUT') return true
      if (e.key === ' ' || e.key === 'k') {
        e.preventDefault()
        togglePlay(video)
      } else if (e.key === 'm') {
        // Imperative DOM API: sets the <video> element's own muted property,
        // not a React-managed value.
        // eslint-disable-next-line react-hooks/immutability
        if (video) video.muted = !video.muted
      } else if (e.key === 'f') {
        toggleFullscreen()
      } else {
        return false
      }
      return true
    },
    [video, toggleFullscreen]
  )

  // Forced visible whenever paused/errored/menu-open, regardless of the raw
  // fade-timer state — see the effect above.
  const effectivelyVisible =
    controlsVisible || !playing || error !== null || menuOpen || focusInside

  return {
    containerRef,
    controlsVisible: effectivelyVisible,
    uiVisibility: effectivelyVisible
      ? 'opacity-100 transition-opacity duration-300'
      : 'opacity-0 pointer-events-none transition-opacity duration-300',
    wake,
    setMenuOpen,
    onVideoClick,
    toggleFullscreen,
    onBaseKeyDown
  }
}
