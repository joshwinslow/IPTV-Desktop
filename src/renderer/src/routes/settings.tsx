import BreadCrumbs from '@renderer/components/BreadCrumbs'
import { createFileRoute } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { Monitor, MonitorPlay, Moon, Save, Server, Sun, SunMoon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { loadCredentials, saveCredentials, clearCredentials } from '@renderer/api/xtream-service'
import { getLiveBufferSeconds, setLiveBufferSeconds } from '@renderer/lib/playerSettings'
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

function SettingsPage(): React.JSX.Element {
  const [serverUrl, setServerUrl] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saved, setSaved] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [liveBuffer, setLiveBuffer] = useState(getLiveBufferSeconds)
  const themePreference = useThemePreference()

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

  const validate = (): Record<string, string> => {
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

  const handleSave = async (e: React.FormEvent): Promise<void> => {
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

  const handleReset = async (): Promise<void> => {
    setServerUrl('')
    setUsername('')
    setPassword('')
    setErrors({})
    setSaveError(null)
    await clearCredentials()
  }

  return (
    <div>
      <BreadCrumbs crumbs={[{ label: 'Home', to: '/' }, { label: 'Settings' }]} />

      <div className="px-6 md:px-7 lg:px-8 xl:px-8 2xl:px-8 pb-6 md:pb-7 lg:pb-8 xl:pb-8 2xl:pb-8">
        <div className="max-w-2xl mx-auto">
          <div className="mb-10">
            <h1 className="text-[20px] md:text-[22px] lg:text-[24px] xl:text-[26px] 2xl:text-[28px] font-semibold leading-8 tracking-tight text-foreground mb-2">
              Application Settings
            </h1>
            <p className="text-[13px] md:text-[14px] lg:text-[14px] xl:text-[15px] 2xl:text-[15px] text-on-surface-variant">
              Manage your connection sources and application preferences.
            </p>
          </div>

          {/* Settings card */}
          <div className="glass-panel rounded-2xl overflow-hidden">
            {/* Card header */}
            <div className="px-5 md:px-6 lg:px-6 xl:px-7 2xl:px-7 py-4 md:py-4.5 lg:py-5 xl:py-5 2xl:py-5 border-b border-outline-variant">
              <div className="flex items-center gap-2.5 md:gap-3 lg:gap-3 xl:gap-3.5 2xl:gap-3.5">
                <Server className="size-[18px] md:size-5 lg:size-5 xl:size-[22px] 2xl:size-6 text-primary" />
                <h2 className="text-[16px] md:text-[17px] lg:text-[18px] xl:text-[19px] 2xl:text-[20px] font-semibold tracking-tight text-foreground">
                  EPG Source
                </h2>
              </div>
              <p className="mt-1 text-[12px] md:text-[13px] lg:text-[13px] xl:text-[14px] 2xl:text-[14px] text-on-surface-variant">
                Enter your XMLTV or M3U provider credentials to synchronize your TV guide.
              </p>
            </div>

            {/* Form */}
            <form onSubmit={handleSave} className="p-6 md:p-7 lg:p-8 xl:p-8 2xl:p-8 space-y-6">
              {/* Server URL */}
              <div className="space-y-1.5">
                <label
                  htmlFor="server_url"
                  className="block text-[10px] md:text-[11px] lg:text-[11px] xl:text-[12px] 2xl:text-[12px] font-bold tracking-[0.05em] uppercase text-on-surface-variant"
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
                    className="block text-[10px] md:text-[11px] lg:text-[11px] xl:text-[12px] 2xl:text-[12px] font-bold tracking-[0.05em] uppercase text-on-surface-variant"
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
                    className="block text-[10px] md:text-[11px] lg:text-[11px] xl:text-[12px] 2xl:text-[12px] font-bold tracking-[0.05em] uppercase text-on-surface-variant"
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
                {saveError && (
                  <span className="text-[12px] md:text-[13px] lg:text-[13px] xl:text-[14px] 2xl:text-[14px] text-destructive">
                    {saveError}
                  </span>
                )}
                {saved && (
                  <span className="text-[12px] md:text-[13px] lg:text-[13px] xl:text-[14px] 2xl:text-[14px] text-primary font-medium animate-in fade-in">
                    Saved successfully
                  </span>
                )}
                <button
                  type="button"
                  onClick={handleReset}
                  className="px-4 md:px-5 lg:px-5 xl:px-5.5 2xl:px-5.5 py-1.5 md:py-2 lg:py-2 xl:py-2 2xl:py-2 text-[13px] md:text-[14px] lg:text-[14px] xl:text-[15px] 2xl:text-[15px] text-on-surface-variant hover:bg-surface-container rounded-full transition-colors"
                >
                  Reset to Default
                </button>
                <Button
                  type="submit"
                  className="gap-2 rounded-full shadow-[inset_0_1px_0_0_rgba(255,255,255,0.3),0_8px_20px_rgba(0,0,0,0.25)]"
                >
                  <Save className="size-3.5 md:size-4 lg:size-4 xl:size-[18px] 2xl:size-5" />
                  Save Changes
                </Button>
              </div>
            </form>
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
                  className="block text-[10px] md:text-[11px] lg:text-[11px] xl:text-[12px] 2xl:text-[12px] font-bold tracking-[0.05em] uppercase text-on-surface-variant"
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
              <div className="mt-1 flex justify-between text-[10px] md:text-[11px] lg:text-[11px] xl:text-[12px] 2xl:text-[12px] text-on-surface-variant">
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
                <span className="block text-[10px] md:text-[11px] lg:text-[11px] xl:text-[12px] 2xl:text-[12px] font-bold tracking-[0.05em] uppercase text-on-surface-variant">
                  Theme
                </span>
                <div
                  role="radiogroup"
                  aria-label="Theme"
                  className="flex gap-1 p-1 rounded-full border border-outline-variant"
                >
                  {THEME_OPTIONS.map((option) => (
                    <button
                      key={option.value}
                      role="radio"
                      aria-checked={themePreference === option.value}
                      onClick={() => setThemePreference(option.value)}
                      className={cn(
                        'flex items-center gap-1.5 md:gap-2 lg:gap-2 xl:gap-2 2xl:gap-2 px-3 md:px-3.5 lg:px-4 xl:px-4 2xl:px-4 py-1.5 md:py-1.5 lg:py-2 xl:py-2 2xl:py-2 rounded-full text-[12px] md:text-[13px] lg:text-[13px] xl:text-[14px] 2xl:text-[14px] font-medium transition-colors',
                        themePreference === option.value
                          ? 'text-primary bg-primary/12 font-semibold shadow-[inset_0_1px_0_0_var(--glass-highlight)]'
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
        </div>
      </div>
    </div>
  )
}
