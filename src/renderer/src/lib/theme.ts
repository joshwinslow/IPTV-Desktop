import { useSyncExternalStore } from 'react'

// Theme preference store, seeded from the persisted settings at preload time
// (same pattern as channelLists). 'system' resolves against the OS appearance:
// the main process mirrors this preference into nativeTheme.themeSource, so
// prefers-color-scheme tracks the OS exactly when (and only when) the
// preference is 'system'.

export type ThemePreference = 'light' | 'dark' | 'system'

let preference: ThemePreference = window.api.initialSettings.theme
const systemDark = window.matchMedia('(prefers-color-scheme: dark)')
const listeners = new Set<() => void>()

function applyThemeClass(): void {
  const dark = preference === 'system' ? systemDark.matches : preference === 'dark'
  document.documentElement.classList.toggle('dark', dark)
}

// Fires when the OS appearance flips under 'system', and also after the main
// process moves themeSource in response to setThemePreference — which is what
// corrects the class if applyThemeClass ran before that IPC round-trip landed.
systemDark.addEventListener('change', applyThemeClass)

// Module load runs before the first render, so the app never flashes the
// wrong theme on launch.
applyThemeClass()

export function getThemePreference(): ThemePreference {
  return preference
}

export function setThemePreference(next: ThemePreference): void {
  if (next === preference) return
  preference = next
  applyThemeClass()
  void window.api.updateSettings({ theme: next })
  listeners.forEach((listener) => listener())
}

function subscribe(onStoreChange: () => void): () => void {
  listeners.add(onStoreChange)
  return () => listeners.delete(onStoreChange)
}

export function useThemePreference(): ThemePreference {
  return useSyncExternalStore(subscribe, getThemePreference)
}
