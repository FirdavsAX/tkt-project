// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { describeDevice } from './device'
import { createIdentitySession, type KeptValue } from './identity-session'

const user = {
  id: '00000000-0000-4000-8000-000000000001',
  name: 'Student',
  roles: ['student'],
  language: 'en',
}
const tokens = (accessToken: string, refreshToken: string | null = null) =>
  Response.json({
    status: 'signed_in',
    accessToken,
    accessTokenExpiresAt: '2030-01-01T00:00:00.000Z',
    refreshToken,
    user,
  })
const refused = (code: string, status = 401) =>
  Response.json({ error: { code, message: 'No' } }, { status })

const server = vi.fn<(path: string, body: Record<string, unknown>) => Promise<Response>>()
const paths = () => server.mock.calls.map(([path]) => path.replace('/v1/identity/', ''))

function memory(value: string | null = null): KeptValue & { value: string | null } {
  return {
    value,
    async read() {
      return this.value
    },
    async write(next) {
      this.value = next
    },
  }
}

beforeEach(() => {
  localStorage.clear()
  server.mockReset()
  vi.stubGlobal('fetch', (path: string, init: RequestInit) =>
    server(path, init.body ? JSON.parse(String(init.body)) : {}),
  )
})
afterEach(() => vi.unstubAllGlobals())

test('on the web the cookie restores the session, and requests share one refresh', async () => {
  server.mockImplementation(async () => tokens('a'))
  const session = createIdentitySession()
  expect(await session.load()).toMatchObject({ name: 'Student' })
  expect(server.mock.calls).toEqual([['/v1/identity/sessions/refresh', {}]])
  server.mockImplementation(async () => tokens('b'))
  await Promise.all([session.refresh(), session.refresh()])
  expect(paths()).toHaveLength(2)
})

test('a lost connection is not the end of the session', async () => {
  server.mockRejectedValue(new TypeError('Failed to fetch'))
  const session = createIdentitySession()
  await expect(session.load()).rejects.toMatchObject({ code: 'network' })
  expect(session.isPaused()).toBe(false)
})

test('a paused session keeps its token and continues here', async () => {
  const refreshToken = memory('old')
  const session = createIdentitySession(() => ({ refreshToken, deviceId: memory() }))
  server.mockResolvedValueOnce(refused('session_paused', 409))
  expect(await session.load()).toBeNull()
  expect(session.isPaused()).toBe(true)
  expect(refreshToken.value).toBe('old')

  server.mockResolvedValueOnce(tokens('a', 'new'))
  expect(await session.resume()).toBe(true)
  expect(server).toHaveBeenLastCalledWith('/v1/identity/sessions/resume', { refreshToken: 'old' })
  expect(session.isPaused()).toBe(false)
  expect(refreshToken.value).toBe('new')
})

test('coming back finds out that another device took over', async () => {
  const session = createIdentitySession()
  server.mockResolvedValueOnce(tokens('a'))
  await session.load()
  server
    .mockResolvedValueOnce(refused('unauthorized'))
    .mockResolvedValueOnce(refused('session_paused', 409))
  expect(await session.load()).toBeNull()
  expect(paths()).toEqual(['sessions/refresh', 'me', 'sessions/refresh'])
  expect(session.isPaused()).toBe(true)
})

test('an ended session forgets its token and does not ask the server again', async () => {
  const refreshToken = memory('old')
  const session = createIdentitySession(() => ({ refreshToken, deviceId: memory() }))
  server.mockResolvedValueOnce(refused('session_ended'))
  expect(await session.load()).toBeNull()
  expect(refreshToken.value).toBeNull()
  expect(await session.load()).toBeNull()
  expect(server).toHaveBeenCalledTimes(1)
})

test('the device keeps its ID, also when the browser storage was cleared', async () => {
  const deviceId = memory()
  const vault = () => ({ refreshToken: memory(), deviceId })
  server.mockImplementation(async () => tokens('a', 'r'))
  await createIdentitySession(vault).signInWithInitData('signed', 'en')
  localStorage.clear()
  await createIdentitySession(vault).signInWithInitData('signed', 'en')
  const [first, second] = server.mock.calls.map(([, body]) => body.device)
  expect(first).toMatchObject({ clientId: deviceId.value })
  expect(second).toEqual(first)
})

test('signing out ends the session on the server and here', async () => {
  const refreshToken = memory('old')
  const session = createIdentitySession(() => ({ refreshToken, deviceId: memory() }))
  server.mockResolvedValueOnce(new Response(null, { status: 204 }))
  await session.signOut()
  expect(server).toHaveBeenCalledWith('/v1/identity/sessions/sign-out', { refreshToken: 'old' })
  expect(refreshToken.value).toBeNull()
  expect(session.isSignedOut()).toBe(true)
})

test.each([
  ['Mozilla/5.0 (Windows NT 10.0) Chrome/140.0 Safari/537.36', undefined, 'Chrome, Windows'],
  ['Mozilla/5.0 (Windows NT 10.0) Chrome/140.0 Safari/537.36 Edg/140', undefined, 'Edge, Windows'],
  ['Mozilla/5.0 (Linux; Android 15) Chrome/140.0', 'Telegram', 'Telegram, Android'],
  ['Mozilla/5.0 (iPhone; CPU iPhone OS 19 like Mac OS X)', 'Telegram', 'Telegram, iPhone'],
  ['curl', undefined, undefined],
])('names the device of %s', (userAgent, app, name) => {
  expect(describeDevice(userAgent, app)).toBe(name)
})
