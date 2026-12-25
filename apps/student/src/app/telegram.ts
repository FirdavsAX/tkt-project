import type { AppHost } from '@exam-prep/app-core'

/** The part of Telegram's script the app uses. See https://core.telegram.org/bots/webapps */
export type TelegramWebApp = {
  /** Signed launch data. Only the server can tell whether it is genuine. */
  initData: string
  initDataUnsafe: { user?: { id?: number; language_code?: string } }
  colorScheme: 'light' | 'dark'
  ready(): void
  expand(): void
  isVersionAtLeast(version: string): boolean
  onEvent(event: 'themeChanged', listener: () => void): void
  /** From version 6.9. Asks the user to let the bot write to them. */
  requestWriteAccess?(callback: (allowed: boolean) => void): void
  /** From version 9.0. Encrypted storage on the device. */
  SecureStorage?: {
    getItem(key: string, callback: (error: unknown, value?: string | null) => void): void
    setItem(key: string, value: string, callback: (error: unknown) => void): void
    removeItem(key: string, callback: (error: unknown) => void): void
  }
  /** From version 6.1. Opens the address in the browser, outside Telegram. */
  openLink?(url: string): void
  setHeaderColor(color: string): void
  setBackgroundColor(color: string): void
  setBottomBarColor(color: string): void
  BackButton: { show(): void; hide(): void; onClick(listener: () => void): void }
}

declare global {
  interface Window {
    Telegram?: { WebApp?: TelegramWebApp }
  }
}

const scriptUrl = 'https://telegram.org/js/telegram-web-app.js'
const scriptTimeoutMs = 5000

/** Telegram adds launch data to the address. Its script keeps a copy for page reloads. */
function openedInTelegram() {
  if (window.location.hash.includes('tgWebAppVersion=')) return true
  try {
    return sessionStorage.getItem('__telegram__initParams')?.includes('tgWebAppVersion') ?? false
  } catch {
    return false
  }
}

let startedInTelegram = false

/** Also true when Telegram's script could not be loaded. The address loses its launch data later. */
export const isInTelegram = () => startedInTelegram || telegramInitData() !== null

/** Loads Telegram's script, only inside Telegram. Without it the app works as on the web. */
export async function loadTelegram(): Promise<TelegramWebApp | undefined> {
  if (!openedInTelegram()) return undefined
  startedInTelegram = true
  await new Promise<void>((resolve) => {
    const script = document.createElement('script')
    script.src = scriptUrl
    script.onload = () => resolve()
    script.onerror = () => resolve()
    setTimeout(resolve, scriptTimeoutMs)
    document.head.append(script)
  })
  return window.Telegram?.WebApp
}

/** For the auth feature, which sends it to the server. */
export const telegramInitData = () => window.Telegram?.WebApp?.initData || null

export function telegramHost(webApp: TelegramWebApp, rootPaths: readonly string[]): AppHost {
  webApp.ready()
  webApp.expand()
  const language = webApp.initDataUnsafe.user?.language_code

  return {
    languages: language ? [language] : navigator.languages,
    colorScheme: () => webApp.colorScheme,
    onColorSchemeChange: (listener) => webApp.onEvent('themeChanged', listener),
    themeApplied() {
      const color = toHex(getComputedStyle(document.body).backgroundColor)
      if (!color) return
      // Older versions refuse any color that is not from Telegram's own theme.
      if (webApp.isVersionAtLeast('6.9')) webApp.setHeaderColor(color)
      if (webApp.isVersionAtLeast('6.1')) webApp.setBackgroundColor(color)
      if (webApp.isVersionAtLeast('7.10')) webApp.setBottomBarColor(color)
    },
    attachRouter(router) {
      if (!webApp.isVersionAtLeast('6.1')) return
      const update = () => {
        if (rootPaths.includes(router.state.location.pathname)) webApp.BackButton.hide()
        else webApp.BackButton.show()
      }
      webApp.BackButton.onClick(() => {
        // "default" is the page the app was opened on, so there is nothing to go back to.
        if (router.state.location.key === 'default') void router.navigate('/', { replace: true })
        else void router.navigate(-1)
      })
      update()
      router.subscribe(update)
    },
  }
}

/** Browsers give `rgb(1, 2, 3)`, Telegram takes `#010203`. */
function toHex(color: string) {
  const channels = color.match(/^rgb\((\d+), (\d+), (\d+)\)$/)?.slice(1)
  return (
    channels && `#${channels.map((value) => Number(value).toString(16).padStart(2, '0')).join('')}`
  )
}
