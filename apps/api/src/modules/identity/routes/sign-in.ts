import {
  miniAppSignInSchema,
  refreshTokenSchema,
  replaceDeviceSchema,
  type SessionTokens,
  type SignInResult,
  sessionTokensSchema,
  signInResultSchema,
  startedWebSignInSchema,
  startWebSignInSchema,
  webSignInSchema,
} from '@exam-prep/contracts/identity'
import type { z } from '@hono/zod-openapi'
import type { Context } from 'hono'
import { getCookie } from 'hono/cookie'
import { AppError } from '../../../core/errors'
import { afterResponse } from '../../../core/request'
import { apiRoute } from '../../../core/route'
import { type AppEnv, createRouter } from '../../../module'
import { recordEvent } from '../../operations/events'
import { saveSettings } from '../../operations/notifications'
import { authorizationUrl, exchangeCode } from '../data/telegram-login'
import { readInitData, type TelegramUser } from '../domain/init-data'
import { identityError } from '../errors'
import { refreshSession, signOut } from '../sessions'
import {
  type DeviceInput,
  type OpenedSession,
  type SignInOutcome,
  signIn,
  signInReplacingDevice,
} from '../sign-in'
import {
  accessTokenSeconds,
  randomText,
  readToken,
  refreshTokenSeconds,
  secret,
  signInStepSeconds,
  signToken,
} from '../tokens'
import { clearCookie, refreshCookie, saveCookie, webSignInCookie } from './cookies'

export const signInRoutes = createRouter()

const after = (seconds: number) => new Date(Date.now() + seconds * 1000)
const json = <T extends z.ZodType>(schema: T) => ({ content: { 'application/json': { schema } } })
const body = <T extends z.ZodType>(schema: T) => ({ body: { required: true, ...json(schema) } })

async function sessionTokens(
  c: Context<AppEnv>,
  { sessionId, refreshToken, user }: OpenedSession,
  web: boolean,
): Promise<SessionTokens> {
  const expiresAt = after(accessTokenSeconds)
  const claims = { sub: user.id, sid: sessionId, roles: user.roles }
  const accessToken = await signToken(c.env, 'access', claims, expiresAt)
  if (web) saveCookie(c, refreshCookie, refreshToken, refreshTokenSeconds)
  return {
    status: 'signed_in',
    accessToken,
    accessTokenExpiresAt: expiresAt.toISOString(),
    refreshToken: web ? null : refreshToken,
    user,
  }
}

async function signInResult(
  c: Context<AppEnv>,
  outcome: SignInOutcome,
  device: DeviceInput,
  web: boolean,
): Promise<SignInResult> {
  if (outcome.status === 'device_limit') {
    const ticket = { sub: outcome.userId, web, ...device }
    return {
      status: 'device_limit',
      ticket: await signToken(c.env, 'ticket', ticket, after(signInStepSeconds)),
      ...outcome.list,
    }
  }
  const { session } = outcome
  const event = { name: 'session_started', userId: session.user.id, properties: {} } as const
  afterResponse(c, () => recordEvent(c.var.db, event))
  return sessionTokens(c, session, web)
}

async function signInWithTelegram(
  c: Context<AppEnv>,
  telegramUser: TelegramUser,
  input: Pick<z.output<typeof miniAppSignInSchema>, 'device' | 'language'>,
  web: boolean,
) {
  const { outcome, isNew } = await signIn(c.env, c.var.db, telegramUser, input)
  if (isNew && outcome.status === 'signed_in') {
    const userId = outcome.session.user.id
    const event = { name: 'signed_up', userId, properties: {} } as const
    afterResponse(c, () => recordEvent(c.var.db, event))
    // Only for a new account: later sign-ins must not undo a student who turned messages off.
    if (telegramUser.botAllowed) {
      afterResponse(c, () => saveSettings(c.var.db, userId, { botAllowed: true }))
    }
  }
  return signInResult(c, outcome, input.device, web)
}

const signInResponses = {
  200: {
    description: 'Signed in, or a device to replace has to be chosen first',
    ...json(signInResultSchema),
  },
}

signInRoutes.openapi(
  apiRoute(
    { auth: 'public' },
    {
      method: 'post',
      path: '/sign-in/mini-app',
      request: body(miniAppSignInSchema),
      responses: signInResponses,
    },
  ),
  async (c) => {
    const { initData, ...input } = c.req.valid('json')
    const botToken = secret(c.env, 'TELEGRAM_BOT_TOKEN')
    const telegramUser = await readInitData(initData, botToken, new Date())
    if (!telegramUser) throw identityError('sign_in_invalid')
    return c.json(await signInWithTelegram(c, telegramUser, input, false), 200)
  },
)

signInRoutes.openapi(
  apiRoute(
    { auth: 'public' },
    {
      method: 'post',
      path: '/sign-in/web/start',
      request: body(startWebSignInSchema),
      responses: {
        200: {
          description: 'The Telegram page to open. A cookie ties its answer to this browser',
          ...json(startedWebSignInSchema),
        },
      },
    },
  ),
  async (c) => {
    const { redirectUri } = c.req.valid('json')
    const allowed = (c.env.WEB_REDIRECT_URIS ?? '').split(',').map((uri) => uri.trim())
    if (!allowed.includes(redirectUri)) {
      throw new AppError(400, 'invalid_request', 'This address is not in the settings')
    }
    const request = { state: randomText(), verifier: randomText(), redirectUri }
    const cookie = await signToken(c.env, 'web_sign_in', request, after(signInStepSeconds))
    saveCookie(c, webSignInCookie, cookie, signInStepSeconds)
    return c.json({ authorizationUrl: await authorizationUrl(c.env, request) }, 200)
  },
)

signInRoutes.openapi(
  apiRoute(
    { auth: 'public' },
    {
      method: 'post',
      path: '/sign-in/web/finish',
      request: body(webSignInSchema),
      responses: signInResponses,
    },
  ),
  async (c) => {
    const { code, state, ...input } = c.req.valid('json')
    const request = await readToken(c.env, 'web_sign_in', getCookie(c, webSignInCookie) ?? '')
    if (request?.state !== state) throw identityError('sign_in_invalid')
    clearCookie(c, webSignInCookie)
    const telegramUser = await exchangeCode(c.env, { code, ...request })
    if (!telegramUser) throw identityError('sign_in_invalid')
    return c.json(await signInWithTelegram(c, telegramUser, input, true), 200)
  },
)

signInRoutes.openapi(
  apiRoute(
    { auth: 'public' },
    {
      method: 'post',
      path: '/sign-in/replace-device',
      request: body(replaceDeviceSchema),
      responses: signInResponses,
    },
  ),
  async (c) => {
    const { ticket, deviceId } = c.req.valid('json')
    const claims = await readToken(c.env, 'ticket', ticket)
    if (!claims) throw identityError('sign_in_invalid')
    const device = { clientId: claims.clientId, label: claims.label }
    const outcome = await signInReplacingDevice(c.env, c.var.db, {
      userId: claims.sub,
      device,
      oldDeviceId: deviceId,
    })
    return c.json(await signInResult(c, outcome, device, claims.web), 200)
  },
)

for (const action of ['refresh', 'resume'] as const) {
  signInRoutes.openapi(
    apiRoute(
      // The refresh token is the proof: the access token has usually expired by now.
      { auth: 'public' },
      {
        method: 'post',
        path: `/sessions/${action}`,
        request: body(refreshTokenSchema),
        responses: {
          200: {
            description:
              action === 'refresh'
                ? 'New tokens. The refresh token that was sent no longer works'
                : 'New tokens. This device continues and the other one is paused',
            ...json(sessionTokensSchema),
          },
        },
      },
    ),
    async (c) => {
      const sent = c.req.valid('json').refreshToken
      const outcome = await refreshSession(
        c.env,
        c.var.db,
        sent ?? getCookie(c, refreshCookie) ?? '',
        { resume: action === 'resume' },
      )
      if (outcome.status === 'paused') throw identityError('session_paused')
      if (outcome.status === 'ended') {
        if (!sent) clearCookie(c, refreshCookie)
        throw identityError('session_ended')
      }
      return c.json(await sessionTokens(c, outcome.session, !sent), 200)
    },
  )
}

signInRoutes.openapi(
  apiRoute(
    { auth: 'public' },
    {
      method: 'post',
      path: '/sessions/sign-out',
      request: body(refreshTokenSchema),
      responses: { 204: { description: 'The session is over' } },
    },
  ),
  async (c) => {
    const sent = c.req.valid('json').refreshToken
    await signOut(c.env, c.var.db, sent ?? getCookie(c, refreshCookie) ?? '')
    if (!sent) clearCookie(c, refreshCookie)
    return c.body(null, 204)
  },
)
