import { readStored, writeStored } from './storage'

export const themes = ['system', 'light', 'dark'] as const
export type Theme = (typeof themes)[number]

export type HostTheme = {
  colorScheme(): 'light' | 'dark'
  onColorSchemeChange(listener: () => void): void
  /** Called after every change, so the host can match its own bars. */
  themeApplied(): void
}

export type ThemeStore = {
  get(): Theme
  set(theme: Theme): void
  subscribe(listener: () => void): () => void
}

const storageKey = 'theme'

/** Inside a host such as Telegram, "system" means the host's setting. */
export function createThemeStore(host?: HostTheme): ThemeStore {
  const stored = readStored(storageKey)
  let theme: Theme = themes.find((known) => known === stored) ?? 'system'
  const listeners = new Set<() => void>()

  const apply = () => {
    const scheme = theme === 'system' ? host?.colorScheme() : theme
    if (scheme) document.documentElement.dataset.theme = scheme
    else delete document.documentElement.dataset.theme
    host?.themeApplied()
  }
  apply()
  host?.onColorSchemeChange(apply)

  return {
    get: () => theme,
    set(next) {
      theme = next
      writeStored(storageKey, next)
      apply()
      for (const listener of listeners) listener()
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}
