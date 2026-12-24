// @vitest-environment jsdom
import { createIdentitySession } from '@exam-prep/app-core'
import { createTestApp } from '@exam-prep/app-core/testing'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { act, StrictMode } from 'react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { TelegramWebApp } from '../../app/telegram'
import { SignInPage } from './SignInPage'
import { keptValue, telegramVault } from './vault'

const localeFiles = import.meta.glob('../../locales/*/*.json', { eager: true, import: 'default' })
const user = {
  id: '00000000-0000-4000-8000-000000000001',
  name: 'Student',
  roles: ['student'],
  language: 'en',
}
const signedIn = {
  status: 'signed_in',
  accessToken: 'access',
  accessTokenExpiresAt: '2030-01-01T00:00:00.000Z',
  refreshToken: null,
  user,
}
const device = (id: number, label: string | null) => ({
  id: `00000000-0000-4000-8000-00000000001${id}`,
  label,
  lastSeenAt: '2026-12-01T10:00:00.000Z',
  createdAt: '2026-11-01T10:00:00.000Z',
})
const deviceLimit = (replacementsLeft: number) => ({
  status: 'device_limit',
  ticket: 'ticket',
  devices: [device(1, 'Chrome, Windows'), device(2, null)],
  limits: {
    devices: 2,
    replacementsLeft,
    nextReplacementAt: replacementsLeft ? null : '2026-12-30T10:00:00.000Z',
  },
})

type Answer = object | [status: number, code: string]
let answers: Record<string, Answer | Answer[]>
let requests: { path: string; body: Record<string, unknown> }[]
const sent = (path: string) => requests.filter((request) => request.path === path)

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  requests = []
  answers = { 'sessions/refresh': [401, 'session_ended'], me: user }
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const path = url.replace('/v1/identity/', '')
    requests.push({ path, body: init.body ? JSON.parse(String(init.body)) : {} })
    const answer = answers[path]
    if (!answer) throw new TypeError('Failed to fetch')
    if (Array.isArray(answer) && typeof answer[0] === 'number') {
      return Response.json({ error: { code: answer[1], message: '' } }, { status: answer[0] })
    }
    return Response.json(answer)
  })
})
afterEach(() => {
  cleanup()
  delete window.Telegram
  vi.unstubAllGlobals()
})

const openPage = vi.fn()
async function open(path = '/lesson?part=2') {
  const session = createIdentitySession(telegramVault)
  const app = await createTestApp({
    shell: null,
    sections: [],
    features: [
      {
        path: '/login',
        element: <SignInPage session={session} openPage={openPage} />,
        handle: { public: true },
      },
      { path: '/lesson', element: <h1>Lesson</h1>, handle: { bare: true } },
      { path: '/', element: <h1>Home page</h1>, handle: { bare: true } },
    ],
    localeFiles,
    sessionSource: session,
    path,
  })
  render(<StrictMode>{app.element}</StrictMode>)
  return { ...app, session }
}

function openInTelegram() {
  window.Telegram = {
    WebApp: {
      initData: 'signed',
      initDataUnsafe: { user: { id: Math.random() } },
      isVersionAtLeast: () => false,
    } as unknown as TelegramWebApp,
  }
}

const click = async (name: string) => fireEvent.click(await screen.findByRole('button', { name }))

test('web sign-in goes to Telegram and comes back to the page it started from', async () => {
  answers['sign-in/web/start'] = { authorizationUrl: 'https://oauth.telegram.org/auth?x=1' }
  await open()
  await click('Log in with Telegram')
  await vi.waitFor(() =>
    expect(openPage).toHaveBeenCalledWith('https://oauth.telegram.org/auth?x=1'),
  )
  expect(sent('sign-in/web/start')[0]?.body).toEqual({
    redirectUri: `${window.location.origin}/login`,
  })
  cleanup()

  answers['sign-in/web/finish'] = signedIn
  const { router } = await open('/login?code=c&state=s')
  expect(await screen.findByText('Lesson')).toBeDefined()
  expect(router.state.location.search).toBe('?part=2')
  expect(sent('sign-in/web/finish')).toHaveLength(1)
  expect(sent('sign-in/web/finish')[0]?.body).toMatchObject({ code: 'c', state: 's' })
})

test('a refused web sign-in can start again', async () => {
  answers['sign-in/web/finish'] = [401, 'sign_in_invalid']
  const { router } = await open('/login?code=c&state=s')
  expect((await screen.findByRole('alert')).textContent).toContain('did not confirm')
  expect(router.state.location.search).toBe('')
  expect(screen.getByRole('button', { name: 'Log in with Telegram' })).toBeDefined()
})

test('a Mini App signs in without a click', async () => {
  openInTelegram()
  answers['sign-in/mini-app'] = { ...signedIn, refreshToken: 'refresh' }
  await open()
  expect(await screen.findByText('Lesson')).toBeDefined()
  expect(sent('sign-in/mini-app')).toHaveLength(1)
  expect(sent('sign-in/mini-app')[0]?.body).toMatchObject({ initData: 'signed' })
})

test('old launch data asks to open the app again, a lost connection only to retry', async () => {
  openInTelegram()
  answers['sign-in/mini-app'] = [401, 'sign_in_invalid']
  await open()
  expect((await screen.findByRole('alert')).textContent).toContain('open it from the bot again')
  expect(screen.queryByRole('button')).toBeNull()
  cleanup()

  delete answers['sign-in/mini-app']
  await open()
  await screen.findByRole('button', { name: 'Try again' })
  answers['sign-in/mini-app'] = { ...signedIn, refreshToken: 'refresh' }
  await click('Try again')
  expect(await screen.findByText('Lesson')).toBeDefined()
})

test('the first device learns that another one took over and continues here', async () => {
  answers['sessions/refresh'] = signedIn
  await open()
  await screen.findByText('Lesson')

  answers.me = [401, 'unauthorized']
  answers['sessions/refresh'] = [409, 'session_paused']
  act(() => void document.dispatchEvent(new Event('visibilitychange', { bubbles: true })))
  expect(await screen.findByText('Your account is open on another device')).toBeDefined()
  expect(screen.queryByText('Lesson')).toBeNull()

  answers.me = user
  answers['sessions/resume'] = signedIn
  await click('Continue here')
  expect(await screen.findByText('Lesson')).toBeDefined()
})

test('a third device asks which one to replace', async () => {
  openInTelegram()
  answers['sign-in/mini-app'] = deviceLimit(2)
  await open()
  await click('Replace and continue')
  expect(screen.getByRole('alert').textContent).toBe('Choose a device first.')
  expect(screen.getByText('Replacements left: 2')).toBeDefined()

  fireEvent.click(screen.getByRole('radio', { name: /Unnamed device/ }))
  await click('Replace and continue')
  expect((await screen.findByRole('alert')).textContent).toContain('was not replaced')

  answers['sign-in/replace-device'] = { ...signedIn, refreshToken: 'refresh' }
  await click('Replace and continue')
  expect(await screen.findByText('Lesson')).toBeDefined()
  expect(sent('sign-in/replace-device').at(-1)?.body).toEqual({
    ticket: 'ticket',
    deviceId: device(2, null).id,
  })
})

test('without replacements it says when the next one is possible', async () => {
  openInTelegram()
  answers['sign-in/mini-app'] = deviceLimit(0)
  await open()
  expect(await screen.findByText(/Next replacement: Dec 30, 2026/)).toBeDefined()
  expect(screen.getByText('Chrome, Windows')).toBeDefined()
  expect(screen.queryByRole('button')).toBeNull()
})

test('an address with two slashes does not lead to another site', async () => {
  answers['sign-in/web/start'] = { authorizationUrl: 'https://oauth.telegram.org/auth' }
  await open('//evil.example')
  await click('Log in with Telegram')
  await vi.waitFor(() => expect(sessionStorage.getItem('sign-in-return-path')).toBeTruthy())
  expect(sessionStorage.getItem('sign-in-return-path')).not.toMatch(/^\/\//)
})

test('Telegram storage keeps the token, and an old one goes when saving fails', async () => {
  const stored = new Map([['key', 'old']])
  let full = false
  const webApp = {
    isVersionAtLeast: () => true,
    SecureStorage: {
      getItem: (key, done) => done(null, stored.get(key) ?? null),
      setItem(key, value, done) {
        if (!full) stored.set(key, value)
        done(full ? 'FULL' : null)
      },
      removeItem(key, done) {
        stored.delete(key)
        done(null)
      },
    },
  } as Partial<TelegramWebApp> as TelegramWebApp
  const kept = keptValue(webApp, 'key')
  expect(await kept.read()).toBe('old')
  await kept.write('new')
  expect(stored.get('key')).toBe('new')
  full = true
  await kept.write('newer')
  expect(stored.has('key')).toBe(false)
  expect(await kept.read()).toBe('newer')
})
