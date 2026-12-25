import { randomUUID } from 'node:crypto'
import { errorResponseSchema } from '@exam-prep/contracts/common'
import {
  accountDetailsSchema,
  accountListSchema,
  deviceLimitReachedSchema,
  deviceListSchema,
  type SessionTokens,
  sessionListSchema,
  sessionTokensSchema,
  startedWebSignInSchema,
  userSchema,
} from '@exam-prep/contracts/identity'
import { and, eq } from 'drizzle-orm'
import { sign } from 'hono/jwt'
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { createTestApp } from '../../core/testing'
import { schema } from '../../db'
import { createTestDatabase, type TestDatabase } from '../../db/testing'
import type { Env } from '../../env'
import { readSettings, saveSettings } from '../operations/notifications'
import { hmac, toHex } from './domain/hmac'
import { authenticate } from './sessions'

const firstAdminId = 999
const redirectUri = 'https://student.example/login'
const env = {
  SESSION_SECRET: 'a test secret that is long enough to be used',
  TELEGRAM_BOT_TOKEN: '555:bot-token',
  TELEGRAM_CLIENT_ID: '555',
  TELEGRAM_CLIENT_SECRET: 'client-secret',
  WEB_REDIRECT_URIS: `${redirectUri}, https://studio.example/login`,
  FIRST_ADMIN_TELEGRAM_ID: `${firstAdminId}`,
} as Env

let db: TestDatabase
let app: ReturnType<typeof createTestApp>['app']
let telegramId = 1000

beforeAll(async () => {
  db = await createTestDatabase()
  app = createTestApp({ db, services: { authenticate } }).app
})
beforeEach(async () => {
  telegramId += 1
  await db.delete(schema.appSettings)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

interface Call {
  method?: string
  token?: string
  json?: unknown
  cookie?: string
}

const call = (path: string, { method, token, json, cookie }: Call = {}, bindings = env) =>
  app.request(
    `https://api.example/v1/identity${path}`,
    {
      method: method ?? (json === undefined ? 'GET' : 'POST'),
      headers: {
        ...(json !== undefined && { 'content-type': 'application/json' }),
        ...(token && { authorization: `Bearer ${token}` }),
        ...(cookie && { cookie }),
      },
      ...(json !== undefined && { body: JSON.stringify(json) }),
    },
    bindings,
  )

async function expectError(response: Response, status: number, code: string) {
  expect([response.status, errorResponseSchema.parse(await response.json()).error.code]).toEqual([
    status,
    code,
  ])
}

async function initData(id: number, name = 'Ali', authDate = new Date(), botAllowed = false) {
  const fields = {
    auth_date: `${Math.floor(authDate.getTime() / 1000)}`,
    user: JSON.stringify({
      id,
      first_name: name,
      ...(botAllowed && { allows_write_to_pm: true }),
    }),
  }
  const text = `auth_date=${fields.auth_date}\nuser=${fields.user}`
  const hash = toHex(await hmac(await hmac('WebAppData', env.TELEGRAM_BOT_TOKEN), text))
  return new URLSearchParams({ ...fields, hash }).toString()
}

const miniApp = async (id: number, clientId: string = randomUUID(), label?: string) =>
  call('/sign-in/mini-app', {
    json: { initData: await initData(id), device: { clientId, ...(label && { label }) } },
  })

async function tokens(response: Response | Promise<Response>): Promise<SessionTokens> {
  const answer = await response
  expect(answer.status).toBe(200)
  return sessionTokensSchema.parse(await answer.json())
}

const signInAs = (id = telegramId, clientId?: string, label?: string) =>
  tokens(miniApp(id, clientId, label))
const refresh = (refreshToken: string | null) =>
  call('/sessions/refresh', { json: { refreshToken } })
const resume = (refreshToken: string | null) => call('/sessions/resume', { json: { refreshToken } })
const setLimits = (value: unknown) =>
  db.insert(schema.appSettings).values({ key: 'identity.device_limits', value })
const auditOf = (entityId: string) =>
  db.select().from(schema.auditEntries).where(eq(schema.auditEntries.entityId, entityId))

const statuses = async (userId: string) =>
  (await db.select().from(schema.sessions).where(eq(schema.sessions.userId, userId)))
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
    .map((session) => session.endReason ?? session.status)

/** Answers like Telegram's token and key endpoints. */
async function stubTelegram(
  claims: Record<string, unknown>,
  { status = 200, forged = false } = {},
) {
  const generate = () =>
    crypto.subtle.generateKey(
      {
        name: 'RSASSA-PKCS1-v1_5',
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: 'SHA-256',
      },
      true,
      ['sign', 'verify'],
    ) as Promise<CryptoKeyPair>
  const pair = await generate()
  const signer = forged ? await generate() : pair
  const privateKey = (await crypto.subtle.exportKey('jwk', signer.privateKey)) as JsonWebKey
  const publicKey = (await crypto.subtle.exportKey('jwk', pair.publicKey)) as JsonWebKey
  const exp = Math.floor(Date.now() / 1000) + 3600
  const idToken = await sign(
    { iss: 'https://oauth.telegram.org', aud: '555', sub: 'opaque', exp, ...claims },
    { ...privateKey, kid: 'k1', alg: 'RS256' },
  )
  const fetchStub = vi.fn(async (url: string, _init?: RequestInit) =>
    url.endsWith('/token')
      ? Response.json({ id_token: idToken }, { status })
      : Response.json({ keys: [{ ...publicKey, kid: 'k1', alg: 'RS256' }] }),
  )
  vi.stubGlobal('fetch', fetchStub)
  return fetchStub
}

const cookieOf = (response: Response, name: string) =>
  response.headers
    .getSetCookie()
    .find((cookie) => cookie.startsWith(`${name}=`))
    ?.split(';')[0]

async function webSignIn(clientId: string = randomUUID()) {
  const started = await call('/sign-in/web/start', { json: { redirectUri } })
  const { authorizationUrl } = startedWebSignInSchema.parse(await started.json())
  const state = new URL(authorizationUrl).searchParams.get('state')
  const cookie = cookieOf(started, 'web_sign_in') ?? ''
  const finish = (change: object = {}, sentCookie = cookie) =>
    call('/sign-in/web/finish', {
      json: { code: 'code', state, device: { clientId }, ...change },
      cookie: sentCookie,
    })
  return { url: new URL(authorizationUrl), started, finish }
}

test('the Mini App creates an account once and signs in to it again', async () => {
  const data = await initData(telegramId)
  const device = { clientId: randomUUID() }
  const first = await tokens(
    call('/sign-in/mini-app', { json: { initData: data, device, language: 'en' } }),
  )
  expect(first.user).toMatchObject({ name: 'Ali', roles: ['student'], language: 'en' })
  expect(first.refreshToken).not.toBeNull()

  const again = await tokens(
    call('/sign-in/mini-app', {
      json: { initData: await initData(telegramId, 'Vali'), device, language: 'uz-Cyrl' },
    }),
  )
  expect(again.user).toEqual({ ...first.user, name: 'Vali' })
  expect(await statuses(first.user.id)).toEqual(['signed_out', 'active'])

  const events = await db
    .select()
    .from(schema.analyticsEvents)
    .where(eq(schema.analyticsEvents.userId, first.user.id))
  expect(events.map((event) => event.name).sort()).toEqual([
    'session_started',
    'session_started',
    'signed_up',
  ])
})

test('forged and old launch data are refused', async () => {
  const device = { clientId: randomUUID() }
  const old = await initData(telegramId, 'Ali', new Date(Date.now() - 2 * 60 * 60 * 1000))
  const forged = (await initData(telegramId)).replace(`${telegramId}`, `${firstAdminId}`)
  for (const data of [old, forged, 'nonsense']) {
    const response = await call('/sign-in/mini-app', { json: { initData: data, device } })
    await expectError(response, 401, 'sign_in_invalid')
  }
})

test('the web and the Mini App reach the same account', async () => {
  const inTelegram = await signInAs()
  const fetchStub = await stubTelegram({ id: telegramId, name: 'Ali' })
  const { url, started, finish } = await webSignIn()
  expect(url.origin + url.pathname).toBe('https://oauth.telegram.org/auth')
  expect(Object.fromEntries(url.searchParams)).toMatchObject({
    client_id: '555',
    redirect_uri: redirectUri,
    code_challenge_method: 'S256',
  })
  expect(started.headers.get('set-cookie')).toMatch(/HttpOnly.*Secure.*SameSite=Strict/i)

  const finished = await finish()
  const refreshCookie = cookieOf(finished, 'refresh_token')
  const session = await tokens(finished)
  expect(session.user.id).toBe(inTelegram.user.id)
  expect(session.refreshToken).toBeNull()

  const sent = new URLSearchParams(fetchStub.mock.calls[0]?.[1]?.body as URLSearchParams)
  const challenge = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(sent.get('code_verifier') ?? ''),
  )
  expect(Buffer.from(challenge).toString('base64url')).toBe(url.searchParams.get('code_challenge'))

  // The cookie alone refreshes, and the answer replaces it.
  const refreshed = await call('/sessions/refresh', { json: {}, cookie: refreshCookie ?? '' })
  expect(cookieOf(refreshed, 'refresh_token')).not.toBe(refreshCookie)
  expect((await tokens(refreshed)).refreshToken).toBeNull()
})

test('web sign-in refuses another browser, address or state', async () => {
  await stubTelegram({ id: telegramId })
  const { finish } = await webSignIn()
  await expectError(await finish({}, ''), 401, 'sign_in_invalid')
  await expectError(await finish({ state: 'other' }), 401, 'sign_in_invalid')
  const elsewhere = { redirectUri: 'https://evil.example/login' }
  await expectError(await call('/sign-in/web/start', { json: elsewhere }), 400, 'invalid_request')
})

test('web sign-in refuses an ID token that does not hold', async () => {
  const past = Math.floor(Date.now() / 1000) - 10
  for (const [claims, options] of [
    [{ id: telegramId }, { forged: true }],
    [{ id: telegramId }, { status: 400 }],
    [{ id: telegramId, aud: '556' }, {}],
    [{ id: telegramId, iss: 'https://evil.example' }, {}],
    [{ id: telegramId, exp: past }, {}],
    [{}, {}],
  ] as const) {
    await stubTelegram(claims, options)
    await expectError(await (await webSignIn()).finish(), 401, 'sign_in_invalid')
  }
})

test('a Telegram outage and a missing secret are failures of ours, not of the user', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  await stubTelegram({ id: telegramId }, { status: 500 })
  await expectError(await (await webSignIn()).finish(), 500, 'internal_error')

  const json = { initData: await initData(telegramId), device: { clientId: randomUUID() } }
  for (const missing of [{ SESSION_SECRET: '' }, { TELEGRAM_BOT_TOKEN: '' }]) {
    const response = await call('/sign-in/mini-app', { json }, { ...env, ...missing })
    await expectError(response, 500, 'internal_error')
  }
  expect(log).toHaveBeenCalledTimes(3)
})

test('only an access token opens an endpoint, and only for ten minutes', async () => {
  const { accessToken, refreshToken, user } = await signInAs()
  const me = await call('/me', { token: accessToken })
  expect(userSchema.parse(await me.json())).toEqual(user)
  for (const token of [undefined, 'nonsense', refreshToken ?? '', `${accessToken}x`]) {
    await expectError(await call('/me', token ? { token } : {}), 401, 'unauthenticated')
  }
  vi.useFakeTimers({ now: Date.now() + 10 * 60 * 1000 + 1000, toFake: ['Date'] })
  await expectError(await call('/me', { token: accessToken }), 401, 'unauthenticated')
})

test('every account endpoint refuses a visitor', async () => {
  for (const [method, path] of [
    ['GET', '/me'],
    ['PATCH', '/me'],
    ['DELETE', '/me'],
    ['GET', '/devices'],
    ['GET', '/sessions'],
    ['DELETE', `/sessions/${randomUUID()}`],
  ] as const) {
    await expectError(await call(path, { method }), 401, 'unauthenticated')
  }
})

test('a refresh token works once, and using it again ends the session', async () => {
  const first = await signInAs()
  const second = await tokens(refresh(first.refreshToken))
  expect(second.refreshToken).not.toBe(first.refreshToken)

  await expectError(await refresh(first.refreshToken), 401, 'session_ended')
  expect(await statuses(first.user.id)).toEqual(['token_reused'])
  await expectError(await refresh(second.refreshToken), 401, 'session_ended')
  await expectError(await call('/me', { token: second.accessToken }), 401, 'unauthenticated')

  const [session] = await db
    .select()
    .from(schema.sessions)
    .where(eq(schema.sessions.userId, first.user.id))
  expect(await auditOf(session?.id ?? '')).toMatchObject([
    { action: 'session.token_reused', actorId: null },
  ])
  expect(session?.refreshTokenHash).not.toContain(second.refreshToken)
})

test('a made-up token cannot end the session it names', async () => {
  const { refreshToken, user } = await signInAs()
  const [sessionId] = (refreshToken ?? '').split('.')
  for (const forged of [`${sessionId}.${'0'.repeat(64)}.${'0'.repeat(64)}`, 'nonsense', '.']) {
    await expectError(await refresh(forged), 401, 'session_ended')
  }
  expect(await statuses(user.id)).toEqual(['active'])
})

test('an unused session expires', async () => {
  const { refreshToken, user } = await signInAs()
  vi.useFakeTimers({ now: Date.now() + 31 * 24 * 60 * 60 * 1000, toFake: ['Date'] })
  await expectError(await refresh(refreshToken), 401, 'session_ended')
  expect(await statuses(user.id)).toEqual(['expired'])
})

test('the second device pauses the first, which can continue', async () => {
  const phone = await signInAs()
  const laptop = await signInAs()
  expect(await statuses(phone.user.id)).toEqual(['paused', 'active'])
  await expectError(await call('/me', { token: phone.accessToken }), 401, 'unauthenticated')
  await expectError(await refresh(phone.refreshToken), 409, 'session_paused')

  // Moving between own devices is not a replacement and needs no new sign-in.
  const resumed = await tokens(resume(phone.refreshToken))
  expect(await statuses(phone.user.id)).toEqual(['active', 'paused'])
  await expectError(await refresh(laptop.refreshToken), 409, 'session_paused')
  const devices = await call('/devices', { token: resumed.accessToken })
  expect(deviceListSchema.parse(await devices.json()).limits?.replacementsLeft).toBe(3)
})

test('a third device replaces one, three times in thirty days', async () => {
  await signInAs(telegramId, randomUUID(), 'Phone')
  const { user } = await signInAs(telegramId, randomUUID(), 'Laptop')

  async function replace(label: string) {
    const stopped = await miniApp(telegramId, randomUUID(), label)
    const { ticket, devices, limits } = deviceLimitReachedSchema.parse(await stopped.json())
    const json = { ticket, deviceId: devices[0]?.id }
    return { limits, ticket, response: await call('/sign-in/replace-device', { json }) }
  }
  for (const left of [3, 2, 1]) {
    const { limits, response } = await replace(`New ${left}`)
    expect(limits).toMatchObject({ replacementsLeft: left, nextReplacementAt: null })
    await tokens(response)
  }
  expect((await statuses(user.id)).filter((status) => status === 'device_replaced')).toHaveLength(3)

  const refused = await replace('One too many')
  expect(refused.limits?.replacementsLeft).toBe(0)
  expect(refused.limits?.nextReplacementAt).not.toBeNull()
  await expectError(refused.response, 409, 'device_replacement_limit')

  // An admin forgives the earlier replacements.
  const admin = await signInAs(firstAdminId)
  const reset = await call(`/users/${user.id}/device-limit/reset`, {
    token: admin.accessToken,
    json: { reason: 'New phone' },
  })
  expect(accountDetailsSchema.parse(await reset.json()).limits?.replacementsLeft).toBe(3)
  expect(await auditOf(user.id)).toMatchObject([
    { action: 'device_limit.reset', actorId: admin.user.id, reason: 'New phone' },
  ])
  await tokens((await replace('After the reset')).response)
})

test('a replacement needs a valid ticket and an own device', async () => {
  const other = await signInAs()
  const otherDevices = await call('/devices', { token: other.accessToken })
  const [foreign] = deviceListSchema.parse(await otherDevices.json()).devices
  telegramId += 1
  await signInAs()
  const { accessToken } = await signInAs()
  const stopped = deviceLimitReachedSchema.parse(await (await miniApp(telegramId)).json())
  const replace = (ticket: string) =>
    call('/sign-in/replace-device', { json: { ticket, deviceId: foreign?.id } })
  await expectError(await replace(stopped.ticket), 404, 'not_found')
  await expectError(await replace(accessToken), 401, 'sign_in_invalid')
  await expectError(await call('/me', { token: stopped.ticket }), 401, 'unauthenticated')
})

test('the limits come from the settings', async () => {
  await setLimits({ devices: 3, activeSessions: 2, replacements: 1 })
  const { user } = await signInAs()
  await signInAs()
  await signInAs()
  expect(await statuses(user.id)).toEqual(['paused', 'active', 'active'])
  const stopped = deviceLimitReachedSchema.parse(await (await miniApp(telegramId)).json())
  expect(stopped.limits).toMatchObject({ devices: 3, replacementsLeft: 1 })
})

test('a broken setting falls back to the defaults', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  await setLimits({ devices: 'many' })
  const { accessToken } = await signInAs()
  const devices = await call('/devices', { token: accessToken })
  expect(deviceListSchema.parse(await devices.json()).limits?.devices).toBe(2)
  expect(log).toHaveBeenCalled()
})

test('users see and close their own sessions only', async () => {
  const other = await signInAs()
  telegramId += 1
  await signInAs(telegramId, randomUUID(), 'Phone')
  const { accessToken: token, user } = await signInAs(telegramId, randomUUID(), 'Laptop')
  const { sessions } = sessionListSchema.parse(await (await call('/sessions', { token })).json())
  expect(sessions).toMatchObject([
    { status: 'active', isCurrent: true, deviceLabel: 'Laptop' },
    { status: 'paused', isCurrent: false, deviceLabel: 'Phone' },
  ])

  const close = (id: string | undefined) => call(`/sessions/${id}`, { method: 'DELETE', token })
  expect((await close(sessions[1]?.id)).status).toBe(204)
  expect(await statuses(user.id)).toEqual(['signed_out', 'active'])
  const [foreign] = await db
    .select()
    .from(schema.sessions)
    .where(eq(schema.sessions.userId, other.user.id))
  await expectError(await close(foreign?.id), 404, 'not_found')
  expect(await statuses(other.user.id)).toEqual(['active'])
})

test('signing out ends the session and clears the cookie', async () => {
  const { refreshToken, user } = await signInAs()
  const response = await call('/sessions/sign-out', {
    json: {},
    cookie: `refresh_token=${refreshToken}`,
  })
  expect(response.status).toBe(204)
  expect(response.headers.get('set-cookie')).toMatch(/^refresh_token=;.*Max-Age=0/)
  expect(await statuses(user.id)).toEqual(['signed_out'])
  const ended = await call('/sessions/refresh', {
    json: {},
    cookie: `refresh_token=${refreshToken}`,
  })
  expect(ended.headers.get('set-cookie')).toMatch(/^refresh_token=;.*Max-Age=0/)
  await expectError(ended, 401, 'session_ended')
})

test('the chosen language is saved', async () => {
  const { accessToken: token } = await signInAs()
  const change = (language: string) => call('/me', { method: 'PATCH', token, json: { language } })
  expect(userSchema.parse(await (await change('uz-Cyrl')).json()).language).toBe('uz-Cyrl')
  await expectError(await change('fr'), 400, 'invalid_request')
  expect((await signInAs()).user.language).toBe('uz-Cyrl')
})

test('deleting an account erases who it was and keeps the row', async () => {
  const { accessToken: token, refreshToken, user } = await signInAs(telegramId, randomUUID(), 'Ali')
  expect((await call('/me', { method: 'DELETE', token })).status).toBe(204)
  const [row] = await db.select().from(schema.users).where(eq(schema.users.id, user.id))
  expect(row).toMatchObject({ displayName: null, deletedAt: expect.any(Date) })
  const identities = schema.telegramIdentities
  expect(await db.select().from(identities).where(eq(identities.userId, user.id))).toEqual([])
  const devices = await db.select().from(schema.devices).where(eq(schema.devices.userId, user.id))
  expect(devices.map((device) => device.label)).toEqual([null])
  expect(await auditOf(user.id)).toMatchObject([{ action: 'account.deleted', details: {} }])

  await expectError(await call('/me', { token }), 401, 'unauthenticated')
  await expectError(await refresh(refreshToken), 401, 'session_ended')
  expect((await signInAs()).user.id).not.toBe(user.id)
})

test('the first admin comes from the server settings', async () => {
  const { user } = await signInAs(firstAdminId)
  expect(user.roles).toEqual(['student', 'admin'])
  await signInAs(firstAdminId)
  expect(await auditOf(user.id)).toMatchObject([{ action: 'role.granted', actorId: null }])
})

test('an admin gives and takes a role, and both are audited once', async () => {
  const admin = await signInAs(firstAdminId)
  const student = await signInAs()
  const change = (action: 'grant' | 'revoke', role: string, userId = student.user.id) =>
    call(`/users/${userId}/roles/${action}`, {
      token: admin.accessToken,
      json: { role, reason: 'Joined the team' },
    })
  const granted = accountDetailsSchema.parse(await (await change('grant', 'methodist')).json())
  expect(granted).toMatchObject({ roles: ['student', 'methodist'], limits: null })
  expect((await change('grant', 'methodist')).status).toBe(200)

  // Staff have no device limit: every sign-in stays active.
  const staff = await signInAs()
  await signInAs()
  await signInAs()
  expect(await statuses(student.user.id)).toEqual(['active', 'active', 'active', 'active'])

  expect((await change('revoke', 'methodist')).status).toBe(200)
  await expectError(await refresh(staff.refreshToken), 401, 'session_ended')
  expect((await auditOf(student.user.id)).map((entry) => entry.action)).toEqual([
    'role.granted',
    'role.revoked',
  ])

  await expectError(await change('revoke', 'admin', admin.user.id), 409, 'own_admin_role')
  await expectError(await change('grant', 'student'), 400, 'invalid_request')
  await expectError(await change('grant', 'admin', randomUUID()), 404, 'not_found')
})

test('a role that was taken away stops working at once', async () => {
  const { user } = await signInAs()
  await db.insert(schema.userRoles).values({ userId: user.id, role: 'admin' })
  const { accessToken: token } = await signInAs()
  expect((await call('/users', { token })).status).toBe(200)
  const roles = schema.userRoles
  await db.delete(roles).where(and(eq(roles.userId, user.id), eq(roles.role, 'admin')))
  await expectError(await call('/users', { token }), 403, 'forbidden')
})

test('an admin finds users by name, Telegram ID and role', async () => {
  const { accessToken: token } = await signInAs(firstAdminId)
  const name = 'Zuhra 100%'
  const json = {
    initData: await initData(telegramId, name),
    device: { clientId: randomUUID() },
  }
  const { user } = await tokens(call('/sign-in/mini-app', { json }))
  const find = async (query: string) =>
    accountListSchema.parse(await (await call(`/users?${query}`, { token })).json())

  const found = { ...user, telegramUserId: `${telegramId}` }
  for (const query of ['search=zuhra', 'search=100%25', `search=${telegramId}`]) {
    expect((await find(query)).users).toEqual([expect.objectContaining(found)])
  }
  expect((await find('search=nobody')).users).toEqual([])
  expect((await find('role=admin')).users.every(({ roles }) => roles.includes('admin'))).toBe(true)
  const page = await find('limit=1')
  expect([page.users.length, page.hasMore]).toEqual([1, true])
  expect((await call(`/users/${user.id}`, { token })).status).toBe(200)
})

test('only an admin reaches the users', async () => {
  const { accessToken: token, user } = await signInAs()
  for (const [method, path] of [
    ['GET', '/users'],
    ['GET', `/users/${user.id}`],
    ['POST', `/users/${user.id}/roles/grant`],
    ['POST', `/users/${user.id}/roles/revoke`],
    ['POST', `/users/${user.id}/device-limit/reset`],
  ] as const) {
    await expectError(await call(path, { method, token }), 403, 'forbidden')
    await expectError(await call(path, { method }), 401, 'unauthenticated')
  }
})

test('a new account remembers that the bot may write, and a later sign-in does not reset it', async () => {
  const signInAllowed = async () =>
    tokens(
      call('/sign-in/mini-app', {
        json: {
          initData: await initData(telegramId, 'Ali', new Date(), true),
          device: { clientId: randomUUID() },
        },
      }),
    )
  const { user } = await signInAllowed()
  expect((await readSettings(db, user.id)).botAllowed).toBe(true)
  await saveSettings(db, user.id, { botAllowed: false })
  await signInAllowed()
  expect((await readSettings(db, user.id)).botAllowed).toBe(false)

  telegramId += 1
  const silent = await signInAs()
  expect((await readSettings(db, silent.user.id)).botAllowed).toBe(false)
})
