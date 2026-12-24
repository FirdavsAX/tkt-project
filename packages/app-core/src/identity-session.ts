import {
  type SignInResult,
  sessionTokensSchema,
  signInResultSchema,
  startedWebSignInSchema,
  userSchema,
} from '@exam-prep/contracts/identity'
import type { Language } from '@exam-prep/ui/i18n'
import { z } from 'zod'
import { ApiError, createApi } from './api'
import { describeDevice } from './device'
import type { SessionSource, User } from './session'
import { readStored, writeStored } from './storage'

export type KeptValue = {
  read(): Promise<string | null>
  write(value: string | null): Promise<void>
}

/** Where an app without cookies keeps what must survive a restart. */
export type Vault = { refreshToken: KeptValue; deviceId: KeptValue }

export type IdentitySession = SessionSource & {
  /** This device's session waits because another device is in use. */
  isPaused(): boolean
  /** The user signed out here, so they must not be signed in again without asking. */
  isSignedOut(): boolean
  /** Continues on this device and pauses the other one. False when the session is over. */
  resume(): Promise<boolean>
  /** Returns the Telegram page to open. */
  startWebSignIn(redirectUri: string): Promise<string>
  finishWebSignIn(
    answer: { code: string; state: string },
    language: Language,
  ): Promise<SignInResult>
  signInWithInitData(initData: string, language: Language): Promise<SignInResult>
  replaceDevice(ticket: string, deviceId: string): Promise<SignInResult>
  signOut(): Promise<void>
}

const timeoutMs = 20_000
const deviceIdKey = 'device-id'

/**
 * Signs in through the identity API. Without a vault the refresh token stays in an HttpOnly cookie.
 * `vault` is called on every use, because Telegram's script loads after this module.
 */
export function createIdentitySession(vault: () => Vault | null = () => null): IdentitySession {
  let accessToken: string | null = null
  let user: User | null = null
  let paused = false
  let signedOut = false
  let knownDeviceId: string | null = null

  const exclusive = createLock()
  const anonymous = createApi({
    accessToken: () => null,
    refresh: async () => false,
    onSignedOut: () => {},
  })
  const signedIn = createApi({
    accessToken: () => accessToken,
    refresh: () => renew('refresh'),
    onSignedOut: () => {},
  })
  const post = <Schema extends z.ZodType>(schema: Schema, path: string, body: unknown) =>
    anonymous(schema, `/v1/identity/${path}`, {
      method: 'POST',
      body,
      signal: AbortSignal.timeout(timeoutMs),
    })

  async function keep(tokens: z.output<typeof sessionTokensSchema>) {
    accessToken = tokens.accessToken
    user = tokens.user
    paused = false
    signedOut = false
    await vault()?.refreshToken.write(tokens.refreshToken)
  }

  const tokenBody = (token: string | null | undefined) => (token ? { refreshToken: token } : {})

  function renew(action: 'refresh' | 'resume'): Promise<boolean> {
    const before = accessToken
    return exclusive(async () => {
      // Another request renewed or lost the session while this one waited.
      if (action === 'refresh' && accessToken !== before) return accessToken !== null
      const kept = vault()?.refreshToken
      const token = await kept?.read()
      if (kept && !token) {
        accessToken = null
        paused = false
        return false
      }
      try {
        await keep(await post(sessionTokensSchema, `sessions/${action}`, tokenBody(token)))
        return true
      } catch (error) {
        const code = error instanceof ApiError ? error.code : null
        if (code !== 'session_paused' && code !== 'session_ended') throw error
        accessToken = null
        paused = code === 'session_paused'
        if (!paused) await kept?.write(null)
        return false
      }
    })
  }

  async function device() {
    const backup = vault()?.deviceId
    const stored = knownDeviceId ?? readStored(deviceIdKey) ?? (await backup?.read())
    knownDeviceId = z.uuid().safeParse(stored).data ?? crypto.randomUUID()
    writeStored(deviceIdKey, knownDeviceId)
    await backup?.write(knownDeviceId)
    return {
      clientId: knownDeviceId,
      label: describeDevice(navigator.userAgent, vault() ? 'Telegram' : undefined),
    }
  }

  const signIn = (path: string, body: () => Promise<unknown>) =>
    exclusive(async () => {
      const result = await post(signInResultSchema, `sign-in/${path}`, await body())
      if (result.status === 'signed_in') await keep(result)
      return result
    })

  return {
    async load() {
      if (!accessToken) return (await renew('refresh')) ? user : null
      try {
        return await signedIn(userSchema, '/v1/identity/me')
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null
        throw error
      }
    },
    accessToken: () => accessToken,
    refresh: () => renew('refresh'),
    async saveLanguage(language) {
      await signedIn(userSchema, '/v1/identity/me', { method: 'PATCH', body: { language } })
    },
    isPaused: () => paused,
    isSignedOut: () => signedOut,
    resume: () => renew('resume'),
    async startWebSignIn(redirectUri) {
      const started = await post(startedWebSignInSchema, 'sign-in/web/start', { redirectUri })
      return started.authorizationUrl
    },
    finishWebSignIn: (answer, language) =>
      signIn('web/finish', async () => ({ ...answer, device: await device(), language })),
    signInWithInitData: (initData, language) =>
      signIn('mini-app', async () => ({ initData, device: await device(), language })),
    replaceDevice: (ticket, deviceId) =>
      signIn('replace-device', async () => ({ ticket, deviceId })),
    signOut: () =>
      exclusive(async () => {
        const kept = vault()?.refreshToken
        await post(z.undefined(), 'sessions/sign-out', tokenBody(await kept?.read()))
        accessToken = null
        user = null
        paused = false
        signedOut = true
        await kept?.write(null)
      }),
  }
}

/** One at a time, across the browser's tabs too, because a refresh token works once. */
function createLock() {
  let last: Promise<unknown> = Promise.resolve()
  return <T>(work: () => Promise<T>): Promise<T> => {
    if (navigator.locks) return navigator.locks.request('session', work) as Promise<T>
    const next = last.then(work, work)
    last = next.catch(() => {})
    return next
  }
}
