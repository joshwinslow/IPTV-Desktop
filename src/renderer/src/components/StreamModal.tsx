import { useCallback, useEffect, useRef, useState } from 'react'
import type Hls from 'hls.js'
import { PictureInPicture2, X } from 'lucide-react'
import type { Stream } from '@renderer/api/xtream-service'
import StreamPlayer from './StreamPlayer'

// How long the close button's pause may lag (or lead) the
// leavepictureinpicture event before resolvePipEnd stops waiting for it and
// treats the exit as a return to the app. The two arrive as separate IPCs
// from the browser process, racing each other — in practice the gap is a few
// milliseconds; this is generous margin for a busy renderer.
const PIP_PAUSE_RACE_MS = 300

type Props = {
  streamId: number
  stream?: Stream
  // The whole guide wrapper (table + persistent bar), not just this modal —
  // fullscreening only the modal's own box would leave the persistent
  // PlayerControls bar outside the fullscreen subtree with no way to control
  // playback. Forwarded straight through to StreamPlayer, which is what
  // actually calls requestFullscreen() on double-click/'f'.
  containerRef: React.RefObject<HTMLDivElement | null>
  onClose: () => void
  onVideoElChange?: (video: HTMLVideoElement | null) => void
  onHlsChange?: (hls: Hls | null) => void
  onDolbyChange?: (dolby: boolean) => void
}

/**
 * Table view's video modal: a centered glass card over a whole-window dim
 * backdrop, with close + popout (native Picture-in-Picture) buttons. The
 * persistent PlayerControls bar lives outside this component (see
 * PlayerGuideSplit) — this is a non-modal overlay by design, so the bar
 * stays reachable while it's open.
 *
 * Clicking the backdrop, or the popout button, hands the video to the OS via
 * native PiP instead of a custom mini-player. While popped, the backdrop and
 * card chrome unmount entirely (so the EPG underneath is clickable again) —
 * only StreamPlayer itself stays mounted, collapsed into a 1px offscreen box
 * so the same <video> element keeps playing into the PiP window. Leaving PiP
 * splits on intent: the OS window's close ("X") button shuts the player down
 * entirely, while our own PiP button and the OS window's "back to tab"
 * control bring this modal back — see resolvePipEnd for how that's told
 * apart (the API itself never says which control was used).
 */
export default function StreamModal({
  streamId,
  stream,
  containerRef,
  onClose,
  onVideoElChange,
  onHlsChange,
  onDolbyChange
}: Props): React.JSX.Element {
  const [videoEl, setVideoEl] = useState<HTMLVideoElement | null>(null)
  // requestPictureInPicture() throws InvalidStateError before metadata loads
  // — gates the popout affordance so an instant backdrop click can't no-op.
  const [ready, setReady] = useState(false)
  const [popped, setPopped] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const cardRef = useRef<HTMLDivElement>(null)
  const previouslyFocused = useRef<HTMLElement | null>(null)

  const handleVideoElChange = useCallback(
    (el: HTMLVideoElement | null) => {
      setVideoEl(el)
      onVideoElChange?.(el)
    },
    [onVideoElChange]
  )

  useEffect(() => {
    // No reset-to-false branch for a null videoEl: StreamModal remounts via
    // `key={selectedStream}` on every channel switch (see PlayerGuideSplit),
    // which already resets `ready` to its initial false — an explicit reset
    // here would just be a same-effect setState with no subscription behind
    // it. `markReady` covers metadata that's already loaded by the time this
    // effect runs (readyState check) as well as loading later (the
    // listener) — same function used both ways, mirroring PlayerControls'
    // sync() pattern.
    if (!videoEl) return undefined
    const markReady = (): void => setReady(true)
    if (videoEl.readyState >= 1) markReady()
    videoEl.addEventListener('loadedmetadata', markReady)
    return () => videoEl.removeEventListener('loadedmetadata', markReady)
  }, [videoEl])

  const limboTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastPauseAt = useRef(0)

  // Decides what leaving PiP meant. Read from Chromium's own close path
  // (VideoPictureInPictureWindowControllerImpl — Electron's PiP patch only
  // swaps icons, the behavior is stock): the page is never told which control
  // ended PiP. The one observable difference is that the close ("X") button
  // also sends the player a pause (RequestPause), while "back to tab" and our
  // own exitPictureInPicture() never do. That pause is a separate IPC racing
  // the leave event, so it can land on either side of it:
  // - already paused, and paused just now → the close button's pause won the
  //   race → shut the player down.
  // - still playing → hold the modal hidden and wait out the race: a pause
  //   arriving within PIP_PAUSE_RACE_MS is the close button's (the pause
  //   listener below calls onClose); silence means the user is coming back
  //   to the app → restore the modal.
  // - paused long before leaving → genuinely ambiguous (Chromium skips the
  //   pause for an already-paused player, so close and back-to-tab send
  //   identical IPCs) → restore, the safe reading.
  const resolvePipEnd = useCallback(
    (video: HTMLVideoElement) => {
      if (video.paused) {
        if (performance.now() - lastPauseAt.current < PIP_PAUSE_RACE_MS) onClose()
        else setPopped(false)
        return
      }
      if (limboTimer.current !== null) return
      limboTimer.current = setTimeout(() => {
        limboTimer.current = null
        setPopped(false)
      }, PIP_PAUSE_RACE_MS)
    },
    [onClose]
  )

  useEffect(() => {
    if (!videoEl) return undefined
    const onEnter = (): void => {
      // Re-popping during an armed race window (bar's PiP button) would
      // otherwise let the stale timer un-pop us out from under a live PiP.
      if (limboTimer.current !== null) {
        clearTimeout(limboTimer.current)
        limboTimer.current = null
      }
      setPopped(true)
    }
    const onLeave = (): void => resolvePipEnd(videoEl)
    // Ends the race in resolvePipEnd: a pause landing while the limbo timer
    // is armed is the close button's — shut down. Outside the race window it
    // just timestamps ordinary pauses so resolvePipEnd can tell a just-raced
    // pause from one made minutes ago.
    const onPause = (): void => {
      lastPauseAt.current = performance.now()
      if (limboTimer.current !== null) {
        clearTimeout(limboTimer.current)
        limboTimer.current = null
        onClose()
      }
    }
    videoEl.addEventListener('enterpictureinpicture', onEnter)
    videoEl.addEventListener('leavepictureinpicture', onLeave)
    videoEl.addEventListener('pause', onPause)
    return () => {
      videoEl.removeEventListener('enterpictureinpicture', onEnter)
      videoEl.removeEventListener('leavepictureinpicture', onLeave)
      videoEl.removeEventListener('pause', onPause)
      if (limboTimer.current !== null) {
        clearTimeout(limboTimer.current)
        limboTimer.current = null
      }
    }
  }, [videoEl, resolvePipEnd, onClose])

  // Fallback for the above: Electron ships its own picture-in-picture window
  // chrome (it doesn't include Chrome's browser-UI layer, only the content
  // layer), and its controls were observed not always firing
  // `leavepictureinpicture` reliably — `popped` could get stuck true with
  // nothing ever reacting. Re-checking the real PiP state whenever the app
  // window regains focus (which happens right as the floating PiP window
  // closes) self-heals `popped` regardless of why the event didn't fire,
  // through the same close-vs-restore decision as the leave event proper.
  useEffect(() => {
    const reconcile = (): void => {
      if (popped && videoEl && document.pictureInPictureElement !== videoEl) resolvePipEnd(videoEl)
    }
    window.addEventListener('focus', reconcile)
    document.addEventListener('visibilitychange', reconcile)
    return () => {
      window.removeEventListener('focus', reconcile)
      document.removeEventListener('visibilitychange', reconcile)
    }
  }, [popped, videoEl, resolvePipEnd])

  useEffect(() => {
    const onChange = (): void => setFullscreen(document.fullscreenElement === containerRef.current)
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [containerRef])

  const requestPopout = useCallback(() => {
    if (!videoEl || !ready || !document.pictureInPictureEnabled) return
    videoEl.requestPictureInPicture().catch(() => {})
  }, [videoEl, ready])

  const handleClose = useCallback(() => {
    if (document.pictureInPictureElement === videoEl) {
      document.exitPictureInPicture().catch(() => {})
    }
    onClose()
  }, [videoEl, onClose])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      // Let a fullscreen exit consume its own Escape press rather than also
      // closing the whole player in the same keystroke.
      if (e.key === 'Escape' && !document.fullscreenElement) handleClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [handleClose])

  // Non-modal by design (no focus trap — the persistent bar outside this
  // component must stay keyboard-reachable), but still moves focus in on
  // open and restores it to the triggering row on close, like a dialog.
  useEffect(() => {
    previouslyFocused.current = document.activeElement as HTMLElement | null
    cardRef.current?.focus()
    return () => {
      previouslyFocused.current?.focus?.()
    }
  }, [])

  return (
    <>
      {!popped && (
        <div
          className="fixed inset-0 z-[60] bg-black/40 backdrop-blur-md"
          onClick={requestPopout}
          aria-hidden="true"
        />
      )}

      <div
        ref={cardRef}
        role={popped ? undefined : 'dialog'}
        aria-label={popped ? undefined : (stream?.name ?? 'Video player')}
        tabIndex={-1}
        className={
          popped
            ? 'fixed bottom-0 right-0 z-[80] w-px h-px overflow-hidden opacity-0 pointer-events-none'
            : fullscreen
              ? 'fixed inset-0 z-[80] overflow-hidden outline-none'
              : // Bottom inset is larger than the other three sides — the card
                // floats above the persistent PlayerControls bar (see
                // PlayerGuideSplit), so it needs clearance for the bar's own
                // height plus its bottom-4 offset, not just a matching margin.
                'fixed z-[80] inset-x-8 md:inset-x-16 lg:inset-x-20 xl:inset-x-24 2xl:inset-x-28 top-8 md:top-16 lg:top-20 xl:top-24 2xl:top-28 bottom-24 md:bottom-28 lg:bottom-32 xl:bottom-36 2xl:bottom-40 rounded-3xl overflow-hidden shadow-[var(--glass-shadow)] outline-none focus-visible:ring-2 focus-visible:ring-ring'
        }
      >
        <StreamPlayer
          streamId={streamId}
          stream={stream}
          chrome={false}
          containerRef={containerRef}
          onVideoElChange={handleVideoElChange}
          onHlsChange={onHlsChange}
          onDolbyChange={onDolbyChange}
        />

        {!popped && (
          <div className="absolute top-3 right-3 z-10 flex items-center gap-2">
            {ready && (
              <button
                type="button"
                onClick={requestPopout}
                aria-label="Picture in picture"
                className="p-2.5 md:p-2.5 lg:p-3 xl:p-3 2xl:p-3.5 rounded-full glass-panel text-on-surface-variant hover:text-foreground transition-colors"
              >
                <PictureInPicture2 className="size-4 md:size-[17px] lg:size-[18px] xl:size-[19px] 2xl:size-5" />
              </button>
            )}
            <button
              type="button"
              onClick={handleClose}
              aria-label="Close player"
              className="p-2.5 md:p-2.5 lg:p-3 xl:p-3 2xl:p-3.5 rounded-full glass-panel text-on-surface-variant hover:text-foreground transition-colors"
            >
              <X className="size-4 md:size-[17px] lg:size-[18px] xl:size-[19px] 2xl:size-5" />
            </button>
          </div>
        )}
      </div>
    </>
  )
}
