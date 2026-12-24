// @vitest-environment jsdom
import { createIdentitySession } from '@exam-prep/app-core'
import { createTestApp } from '@exam-prep/app-core/testing'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { SignInPage } from './SignInPage'

const localeFiles = import.meta.glob('../../locales/*/*.json', { eager: true, import: 'default' })
const server = vi.fn<(path: string) => Response>()
const paths = () => server.mock.calls.map(([path]) => path.replace('/v1/identity/', ''))

beforeEach(() => {
  server.mockReset()
  vi.stubGlobal('fetch', async (path: string) => server(path))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

async function comeBackFromTelegram(result: (user: object) => object, roles: string[]) {
  const id = '00000000-0000-4000-8000-000000000001'
  const user = { id, name: 'Test', roles, language: 'en' }
  server.mockImplementation((path) => {
    if (path.endsWith('/web/finish')) return Response.json(result(user))
    if (path.endsWith('/me')) return Response.json(user)
    if (path.endsWith('/sign-out')) return new Response(null, { status: 204 })
    return Response.json({ error: { code: 'session_ended', message: '' } }, { status: 401 })
  })
  const session = createIdentitySession()
  const { element } = await createTestApp({
    shell: null,
    sections: [],
    features: [
      { path: '/login', element: <SignInPage session={session} />, handle: { public: true } },
      { path: '/', element: <h1>Studio home</h1>, handle: { bare: true } },
    ],
    localeFiles,
    sessionSource: session,
    path: '/login?code=c&state=s',
  })
  render(element)
}
const signedIn = (user: object) => ({
  status: 'signed_in',
  accessToken: 'access',
  accessTokenExpiresAt: '2030-01-01T00:00:00.000Z',
  refreshToken: null,
  user,
})

test('staff enter Studio', async () => {
  await comeBackFromTelegram(signedIn, ['student', 'methodist'])
  expect(await screen.findByText('Studio home')).toBeDefined()
})

test('a student is signed out again and told where to go', async () => {
  await comeBackFromTelegram(signedIn, ['student'])
  expect(await screen.findByText('This account cannot open Studio')).toBeDefined()
  expect(screen.queryByText('Studio home')).toBeNull()
  expect(paths()).toContain('sessions/sign-out')
})

test('a student at the device limit is not offered to give up a device for Studio', async () => {
  await comeBackFromTelegram(
    () => ({ status: 'device_limit', ticket: 't', devices: [], limits: null }),
    ['student'],
  )
  expect(await screen.findByText('This account cannot open Studio')).toBeDefined()
})
