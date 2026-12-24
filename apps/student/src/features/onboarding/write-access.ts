import { telegramInitData } from '../../app/telegram'

/**
 * Inside Telegram the user confirms in Telegram's own window. On the web they have already been
 * asked on Telegram's sign-in page, so the click is enough.
 */
export function askWriteAccess(): Promise<boolean> {
  const webApp = window.Telegram?.WebApp
  if (!webApp || !telegramInitData() || !webApp.isVersionAtLeast('6.9')) {
    return Promise.resolve(true)
  }
  return new Promise((resolve) => {
    if (webApp.requestWriteAccess) webApp.requestWriteAccess(resolve)
    else resolve(true)
  })
}
