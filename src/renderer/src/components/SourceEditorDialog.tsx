import { useState } from 'react'
import { Button } from '@renderer/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@renderer/components/ui/dialog'
import { Input } from '@renderer/components/ui/input'

export type SourceFormValues = {
  name: string
  baseUrl: string
  username: string
  password: string
}

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  submitLabel: string
  /** Pre-filled values when editing; empty fields for create. */
  initialValues?: SourceFormValues
  onSubmit: (values: SourceFormValues) => Promise<void>
}

const EMPTY_VALUES: SourceFormValues = { name: '', baseUrl: '', username: '', password: '' }

const labelClass =
  'block text-[10px] md:text-[11px] lg:text-[11px] xl:text-[12px] 2xl:text-[12px] font-bold tracking-[0.05em] uppercase text-on-surface-variant'

/** Add/Edit Source modal shared by the Settings source manager. */
export default function SourceEditorDialog({
  open,
  onOpenChange,
  title,
  submitLabel,
  initialValues = EMPTY_VALUES,
  onSubmit
}: Props): React.JSX.Element {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        {/* Radix unmounts the content on close, so mounting the form inside
            it gives fresh fields (seeded from initialValues) on every open. */}
        <SourceForm
          title={title}
          submitLabel={submitLabel}
          initialValues={initialValues}
          onSubmit={onSubmit}
          close={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  )
}

function SourceForm({
  title,
  submitLabel,
  initialValues,
  onSubmit,
  close
}: {
  title: string
  submitLabel: string
  initialValues: SourceFormValues
  onSubmit: (values: SourceFormValues) => Promise<void>
  close: () => void
}): React.JSX.Element {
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
      try {
        new URL(baseUrl.trim())
      } catch {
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
      await onSubmit({ name, baseUrl, username, password })
      close()
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Unable to save source')
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
      </DialogHeader>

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
          className={errors.baseUrl ? 'border-destructive' : ''}
        />
        {errors.baseUrl && <p className="text-[12px] text-destructive">{errors.baseUrl}</p>}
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
            className={errors.username ? 'border-destructive' : ''}
          />
          {errors.username && <p className="text-[12px] text-destructive">{errors.username}</p>}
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
            className={errors.password ? 'border-destructive' : ''}
          />
          {errors.password && <p className="text-[12px] text-destructive">{errors.password}</p>}
        </div>
      </div>

      {submitError && <p className="text-[12px] text-destructive">{submitError}</p>}

      <DialogFooter>
        <Button type="button" variant="ghost" onClick={close} disabled={submitting}>
          Cancel
        </Button>
        <Button type="submit" disabled={submitting}>
          {submitLabel}
        </Button>
      </DialogFooter>
    </form>
  )
}
