import { useState } from 'react'
import { Input } from '@renderer/components/ui/input'
import { testSourceConnection } from '@renderer/api/xtream-service'

export type SourceFormValues = {
  name: string
  baseUrl: string
  username: string
  password: string
}

const EMPTY_VALUES: SourceFormValues = { name: '', baseUrl: '', username: '', password: '' }

const labelClass =
  'block text-[11px] md:text-[12px] lg:text-[12px] xl:text-[12px] 2xl:text-[13px] font-bold tracking-[0.05em] uppercase text-on-surface-variant'

type Props = {
  /** Rendered at the top of the form, e.g. a DialogHeader/DialogTitle. */
  header?: React.ReactNode
  /** Pre-filled values when editing; empty fields for create. */
  initialValues?: SourceFormValues
  /** Called after the connection test passes. Throw to show an inline error. */
  onSubmit: (values: SourceFormValues) => Promise<void>
  /** Rendered at the bottom of the form (Cancel/Submit buttons). */
  footer: (state: { submitting: boolean }) => React.ReactNode
}

/**
 * Shared Name/URL/Username/Password fields, validation, and pre-save
 * connection test — used by both the Settings add/edit dialog and the
 * first-run setup screen. Header and footer are slots so each caller can
 * supply its own chrome (dialog buttons vs. a single full-width CTA).
 */
export default function SourceForm({
  header,
  initialValues = EMPTY_VALUES,
  onSubmit,
  footer
}: Props): React.JSX.Element {
  const [name, setName] = useState(initialValues.name)
  const [baseUrl, setBaseUrl] = useState(initialValues.baseUrl)
  const [username, setUsername] = useState(initialValues.username)
  const [password, setPassword] = useState(initialValues.password)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const validate = (): Record<string, string> => {
    const e: Record<string, string> = {}
    if (!baseUrl.trim()) e.baseUrl = 'Server URL is required'
    else {
      // Only web URLs: main refuses to store anything else, and ffmpeg is
      // later pointed at this host.
      const protocol = URL.canParse(baseUrl.trim()) ? new URL(baseUrl.trim()).protocol : ''
      if (protocol !== 'http:' && protocol !== 'https:') {
        e.baseUrl = 'Enter a valid URL (e.g. https://provider.example.com)'
      }
    }
    if (!username.trim()) e.username = 'Username is required'
    if (!password.trim()) e.password = 'Password is required'
    return e
  }

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    const errs = validate()
    if (Object.keys(errs).length) {
      setErrors(errs)
      return
    }
    setSubmitting(true)
    setSubmitError(null)
    try {
      await testSourceConnection({ baseUrl, username, password })
      await onSubmit({ name, baseUrl, username, password })
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Unable to save source')
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      {header}

      <div className="space-y-1.5">
        <label htmlFor="source_name" className={labelClass}>
          Name (optional)
        </label>
        <Input
          id="source_name"
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Living-room provider"
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="source_url" className={labelClass}>
          Server URL
        </label>
        <Input
          id="source_url"
          value={baseUrl}
          onChange={(e) => {
            setBaseUrl(e.target.value)
            if (errors.baseUrl) setErrors((prev) => ({ ...prev, baseUrl: '' }))
          }}
          placeholder="https://provider.example.com/api/v1"
          aria-required
          aria-invalid={!!errors.baseUrl}
          aria-describedby={errors.baseUrl ? 'source_url_error' : undefined}
        />
        {errors.baseUrl && (
          <p id="source_url_error" role="alert" className="text-[12px] text-destructive">
            {errors.baseUrl}
          </p>
        )}
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <label htmlFor="source_username" className={labelClass}>
            Username
          </label>
          <Input
            id="source_username"
            value={username}
            onChange={(e) => {
              setUsername(e.target.value)
              if (errors.username) setErrors((prev) => ({ ...prev, username: '' }))
            }}
            placeholder="johndoe_123"
            aria-required
            aria-invalid={!!errors.username}
            aria-describedby={errors.username ? 'source_username_error' : undefined}
          />
          {errors.username && (
            <p id="source_username_error" role="alert" className="text-[12px] text-destructive">
              {errors.username}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="source_password" className={labelClass}>
            Password
          </label>
          <Input
            id="source_password"
            type="password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value)
              if (errors.password) setErrors((prev) => ({ ...prev, password: '' }))
            }}
            placeholder="••••••••"
            aria-required
            aria-invalid={!!errors.password}
            aria-describedby={errors.password ? 'source_password_error' : undefined}
          />
          {errors.password && (
            <p id="source_password_error" role="alert" className="text-[12px] text-destructive">
              {errors.password}
            </p>
          )}
        </div>
      </div>

      {submitError && (
        <p role="alert" className="text-[12px] text-destructive">
          {submitError}
        </p>
      )}

      {footer({ submitting })}
    </form>
  )
}
