import tmdbLogo from '@renderer/assets/tmdb-logo.svg'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { clearTmdbKey, saveTmdbKey, testTmdbKey, useTmdbStatus } from '@renderer/lib/tmdb'
import { cn } from '@/lib/utils'
import { Clapperboard } from 'lucide-react'
import { useState } from 'react'

// Settings card for the user's own TMDB API key (docs/plans/
// genres-and-ratings.md). Optional: nothing else in the app asks for a key,
// and key errors are reported here only.

const KEY_PAGE_URL = 'https://www.themoviedb.org/settings/api'

const labelClass =
  'block text-[11px] md:text-[12px] lg:text-[12px] xl:text-[12px] 2xl:text-[13px] font-bold tracking-[0.05em] uppercase text-on-surface-variant'
const bodyTextClass =
  'text-[12px] md:text-[13px] lg:text-[13px] xl:text-[14px] 2xl:text-[14px] text-on-surface-variant'

const SAVE_ERRORS = {
  invalid:
    'TMDB didn\u2019t accept this key. Check that you copied the whole API key or read access token.',
  unreachable: 'Couldn\u2019t reach TMDB. Check your connection and try again.'
}

function formatChecked(at: number): string {
  return new Date(at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

export default function TmdbSettingsCard(): React.JSX.Element {
  const status = useTmdbStatus()
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState<'save' | 'test' | 'clear' | null>(null)
  const [error, setError] = useState<string | null>(null)

  const run = async (
    kind: 'save' | 'test' | 'clear',
    action: () => Promise<void>
  ): Promise<void> => {
    setBusy(kind)
    setError(null)
    try {
      await action()
    } catch {
      setError('Something went wrong. Try again.')
    } finally {
      setBusy(null)
    }
  }

  const save = (event: React.FormEvent): void => {
    event.preventDefault()
    if (!draft.trim()) return
    void run('save', async () => {
      const result = await saveTmdbKey(draft)
      if (result.ok) setDraft('')
      else setError(SAVE_ERRORS[result.reason])
    })
  }

  return (
    <div className="mt-8 glass-panel rounded-2xl overflow-hidden">
      <div className="px-5 md:px-6 lg:px-6 xl:px-7 2xl:px-7 py-4 md:py-4.5 lg:py-5 xl:py-5 2xl:py-5 border-b border-outline-variant">
        <div className="flex items-center gap-2.5 md:gap-3 lg:gap-3 xl:gap-3.5 2xl:gap-3.5">
          <Clapperboard className="size-[18px] md:size-5 lg:size-5 xl:size-[22px] 2xl:size-6 text-primary" />
          <h2 className="text-[16px] md:text-[17px] lg:text-[18px] xl:text-[19px] 2xl:text-[20px] font-semibold tracking-tight text-foreground">
            TMDB
          </h2>
        </div>
        <p className="mt-1 text-[12px] md:text-[13px] lg:text-[13px] xl:text-[14px] 2xl:text-[14px] text-on-surface-variant">
          Optional. Add your own TMDB API key to organize Movies and Series by TMDB&rsquo;s genres
          and ratings.
        </p>
      </div>

      <div className="p-6 md:p-7 lg:p-8 xl:p-8 2xl:p-8">
        {status === null ? (
          <p className={cn(bodyTextClass, 'motion-safe:animate-pulse')}>Loading&hellip;</p>
        ) : !status.hasKey ? (
          <form onSubmit={save}>
            <label htmlFor="tmdb_key" className={labelClass}>
              API Key
            </label>
            <div className="mt-3 flex items-center gap-2">
              <Input
                id="tmdb_key"
                type="password"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="API key or read access token"
                autoComplete="off"
                spellCheck={false}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? 'tmdb_key_error' : 'tmdb_key_help'}
                className="flex-1"
              />
              <Button
                type="submit"
                disabled={!draft.trim() || busy !== null}
                className="rounded-full flex-shrink-0"
              >
                {busy === 'save' ? 'Checking\u2026' : 'Save'}
              </Button>
            </div>
            {error ? (
              <p
                id="tmdb_key_error"
                role="alert"
                className={cn(bodyTextClass, 'mt-3 text-destructive')}
              >
                {error}
              </p>
            ) : (
              <p id="tmdb_key_help" className={cn(bodyTextClass, 'mt-3')}>
                Get a free key at{' '}
                <a
                  href={KEY_PAGE_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-primary-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
                >
                  themoviedb.org
                </a>{' '}
                under Settings &rsaquo; API. The key is stored encrypted on this device.
              </p>
            )}
          </form>
        ) : (
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <span className={labelClass}>API Key</span>
              <p
                role="status"
                className={cn(bodyTextClass, 'mt-1.5', !status.valid && 'text-destructive')}
              >
                {status.valid
                  ? `Working${status.checkedAt ? ` \u00b7 checked ${formatChecked(status.checkedAt)}` : ''}`
                  : 'TMDB rejected this key. Remove it and add a new one.'}
                {status.unreachable && (
                  <span className="block">Couldn’t reach TMDB on the last check.</span>
                )}
              </p>
              {error && (
                <p role="alert" className={cn(bodyTextClass, 'mt-1.5 text-destructive')}>
                  {error}
                </p>
              )}
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              <Button
                variant="outline"
                onClick={() => void run('test', testTmdbKey)}
                disabled={busy !== null}
                className="rounded-full"
              >
                {busy === 'test' ? 'Testing\u2026' : 'Test'}
              </Button>
              <Button
                variant="outline"
                onClick={() => void run('clear', clearTmdbKey)}
                disabled={busy !== null}
                className="rounded-full hover:text-destructive"
              >
                Remove
              </Button>
            </div>
          </div>
        )}

        {/* Required by TMDB's terms of use. */}
        <div className="mt-6 flex items-center gap-3 border-t border-outline-variant pt-5">
          <img
            src={tmdbLogo}
            alt="TMDB"
            className="h-3 md:h-3 lg:h-3.5 xl:h-3.5 2xl:h-4 w-auto flex-shrink-0"
          />
          <p className="text-[12px] md:text-[12px] lg:text-[13px] xl:text-[13px] 2xl:text-[13px] text-on-surface-variant">
            This product uses the TMDB API but is not endorsed or certified by TMDB.
          </p>
        </div>
      </div>
    </div>
  )
}
