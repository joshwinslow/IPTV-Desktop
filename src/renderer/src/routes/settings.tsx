import BreadCrumbs from '@renderer/components/BreadCrumbs'
import { createFileRoute } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { Save, Server } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { loadCredentials, saveCredentials, clearCredentials } from '@renderer/api/xtream-service'

export const Route = createFileRoute('/settings')({
  component: SettingsPage,
})

function SettingsPage() {
  const [serverUrl, setServerUrl] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saved, setSaved] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    loadCredentials().then((creds) => {
      if (cancelled || !creds) return
      setServerUrl(creds.baseUrl)
      setUsername(creds.username)
      setPassword(creds.password)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const validate = () => {
    const e: Record<string, string> = {}
    if (!serverUrl.trim()) e.serverUrl = 'Server URL is required'
    else {
      try {
        new URL(serverUrl.trim())
      } catch {
        e.serverUrl = 'Enter a valid URL (e.g. https://provider.example.com)'
      }
    }
    if (!username.trim()) e.username = 'Username is required'
    if (!password.trim()) e.password = 'Password is required'
    return e
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    const errs = validate()
    if (Object.keys(errs).length) {
      setErrors(errs)
      return
    }
    try {
      await saveCredentials({ baseUrl: serverUrl, username, password })
      setErrors({})
      setSaveError(null)
      setSaved(true)
      setTimeout(() => setSaved(false), 3000)
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Unable to save credentials')
    }
  }

  const handleReset = async () => {
    setServerUrl('')
    setUsername('')
    setPassword('')
    setErrors({})
    setSaveError(null)
    await clearCredentials()
  }

  return (
    <div className="p-8 pt-4">
      {/* Breadcrumb */}
      <div className="mb-4">
        <BreadCrumbs crumbs={[{ label: 'Home', to: '/' }, { label: 'Settings' }]} />
      </div>

      <div className="max-w-2xl mx-auto">
        <div className="mb-10">
          <h1 className="text-[24px] font-semibold leading-8 tracking-tight text-foreground mb-2">
            Application Settings
          </h1>
          <p className="text-[14px] text-on-surface-variant">
            Manage your connection sources and application preferences.
          </p>
        </div>

        {/* Settings card */}
        <div className="bg-card border border-outline-variant rounded-xl overflow-hidden">
          {/* Card header */}
          <div className="px-6 py-5 border-b border-outline-variant">
            <div className="flex items-center gap-3">
              <Server size={20} className="text-primary" />
              <h2 className="text-[18px] font-semibold tracking-tight text-foreground">
                EPG Source
              </h2>
            </div>
            <p className="mt-1 text-[13px] text-on-surface-variant">
              Enter your XMLTV or M3U provider credentials to synchronize your TV guide.
            </p>
          </div>

          {/* Form */}
          <form onSubmit={handleSave} className="p-8 space-y-6">
            {/* Server URL */}
            <div className="space-y-1.5">
              <label
                htmlFor="server_url"
                className="block text-[11px] font-bold tracking-[0.05em] uppercase text-on-surface-variant"
              >
                Server URL
              </label>
              <Input
                id="server_url"
                type="text"
                value={serverUrl}
                onChange={(e) => {
                  setServerUrl(e.target.value)
                  if (errors.serverUrl) setErrors((prev) => ({ ...prev, serverUrl: '' }))
                }}
                placeholder="https://provider.example.com/api/v1"
                className={errors.serverUrl ? 'border-destructive' : ''}
              />
              {errors.serverUrl && (
                <p className="text-[12px] text-destructive">{errors.serverUrl}</p>
              )}
            </div>

            {/* Username + Password row */}
            <div className="grid grid-cols-2 gap-6">
              <div className="space-y-1.5">
                <label
                  htmlFor="username"
                  className="block text-[11px] font-bold tracking-[0.05em] uppercase text-on-surface-variant"
                >
                  Username
                </label>
                <Input
                  id="username"
                  type="text"
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value)
                    if (errors.username) setErrors((prev) => ({ ...prev, username: '' }))
                  }}
                  placeholder="johndoe_123"
                  className={errors.username ? 'border-destructive' : ''}
                />
                {errors.username && (
                  <p className="text-[12px] text-destructive">{errors.username}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="password"
                  className="block text-[11px] font-bold tracking-[0.05em] uppercase text-on-surface-variant"
                >
                  Password
                </label>
                <Input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value)
                    if (errors.password) setErrors((prev) => ({ ...prev, password: '' }))
                  }}
                  placeholder="••••••••"
                  className={errors.password ? 'border-destructive' : ''}
                />
                {errors.password && (
                  <p className="text-[12px] text-destructive">{errors.password}</p>
                )}
              </div>
            </div>

            {/* Actions */}
            <div className="pt-6 border-t border-outline-variant flex justify-end items-center gap-4">
              {saveError && <span className="text-[13px] text-destructive">{saveError}</span>}
              {saved && (
                <span className="text-[13px] text-primary font-medium animate-in fade-in">
                  Saved successfully
                </span>
              )}
              <button
                type="button"
                onClick={handleReset}
                className="px-5 py-2 text-[14px] text-on-surface-variant hover:bg-surface-container rounded transition-colors"
              >
                Reset to Default
              </button>
              <Button type="submit" className="gap-2">
                <Save size={16} />
                Save Changes
              </Button>
            </div>
          </form>
        </div>
      </div>
    </div>
  )
}
