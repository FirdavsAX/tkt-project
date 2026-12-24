import type { KeptValue, Vault } from '@exam-prep/app-core'
import { type TelegramWebApp, telegramInitData } from '../../app/telegram'

/** Telegram may never answer, and signing in must not wait for it. */
const timeoutMs = 3000

let current: { userId: number | undefined; vault: Vault } | null = null

/** A Mini App does not rely on cookies. Null on the web. */
export function telegramVault(): Vault | null {
  const webApp = window.Telegram?.WebApp
  if (!webApp || !telegramInitData()) return null
  // Several Telegram accounts can share a phone, and each has its own session.
  const userId = webApp.initDataUnsafe.user?.id
  if (current?.userId !== userId || !current) {
    const vault = {
      refreshToken: keptValue(webApp, `refresh-token-${userId}`),
      deviceId: keptValue(webApp, 'device-id'),
    }
    current = { userId, vault }
  }
  return current.vault
}

/** Kept in Telegram's encrypted storage and, where that is missing, only until the app closes. */
export function keptValue(webApp: TelegramWebApp, key: string): KeptValue {
  const storage = webApp.isVersionAtLeast('9.0') ? webApp.SecureStorage : undefined
  let memory: string | null = null
  return {
    async read() {
      if (memory === null && storage) {
        memory = await ask<string | null>(null, (done) =>
          storage.getItem(key, (error, value) => done(error ? null : (value ?? null))),
        )
      }
      return memory
    },
    async write(value) {
      memory = value
      if (!storage) return
      const remove = () => ask(false, (done) => storage.removeItem(key, (error) => done(!error)))
      if (value === null) {
        await remove()
        return
      }
      const saved = await ask(false, (done) => storage.setItem(key, value, (error) => done(!error)))
      // An old refresh token would look stolen the next time the app opens.
      if (!saved) await remove()
    },
  }
}

function ask<T>(fallback: T, start: (done: (value: T) => void) => void): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), timeoutMs)
    try {
      start((value) => {
        clearTimeout(timer)
        resolve(value)
      })
    } catch {
      clearTimeout(timer)
      resolve(fallback)
    }
  })
}
