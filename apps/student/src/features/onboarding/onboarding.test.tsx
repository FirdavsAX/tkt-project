// @vitest-environment jsdom
import { createTestApp } from '@exam-prep/app-core/testing'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { TelegramWebApp } from '../../app/telegram'
import { routes } from './routes'

const localeFiles = import.meta.glob('../../locales/*/*.json', { eager: true, import: 'default' })
const server = vi.fn<(method: string) => Promise<Response>>()
const methods = () => server.mock.calls.map(([method]) => method)
let userId = 0

beforeEach(() => {
  localStorage.clear()
  userId += 1
  server.mockReset()
  server.mockImplementation(async (method) =>
    Response.json({ botAllowed: method === 'PUT', remindersEnabled: false }),
  )
  vi.stubGlobal('fetch', (_path: string, init: RequestInit) => server(init.method ?? 'GET'))
})
afterEach(() => {
  cleanup()
  delete window.Telegram
  vi.unstubAllGlobals()
})

async function open() {
  const { element } = await createTestApp({
    shell: null,
    sections: [],
    features: [...routes, { path: '/lesson', element: <h1>Lesson</h1>, handle: { bare: true } }],
    localeFiles,
    sessionSource: {
      load: async () => ({ id: String(userId), name: 'Aziza', roles: ['student'] }),
    },
    path: '/lesson',
  })
  render(element)
}
const click = async (name: string) => fireEvent.click(await screen.findByRole('button', { name }))
async function agree() {
  fireEvent.click(await screen.findByRole('checkbox'))
  await click('Continue')
}

test('comes first, needs consent, and does not come back', async () => {
  await open()
  expect(await screen.findByRole('heading', { name: 'Welcome, Aziza' })).toBeDefined()
  await click('Continue')
  expect(screen.getByText('Give your consent to continue.')).toBeDefined()
  await agree()
  await click('Not now')
  expect(await screen.findByText('Lesson')).toBeDefined()
  expect(methods()).toEqual(['GET'])
  cleanup()
  await open()
  expect(await screen.findByText('Lesson')).toBeDefined()
})

test('a web student allows bot messages, also after a failure', async () => {
  await open()
  await agree()
  await screen.findByRole('button', { name: 'Allow' })
  server.mockRejectedValueOnce(new TypeError('Failed to fetch'))
  await click('Allow')
  expect((await screen.findByRole('alert')).textContent).toContain('was not saved')
  await click('Allow')
  expect(await screen.findByText('Lesson')).toBeDefined()
  expect(methods()).toEqual(['GET', 'PUT', 'PUT'])
})

test('is not asked again when Telegram already has the permission', async () => {
  server.mockImplementation(async () =>
    Response.json({ botAllowed: true, remindersEnabled: false }),
  )
  await open()
  await agree()
  expect(await screen.findByText('Lesson')).toBeDefined()
  expect(methods()).toEqual(['GET'])
})

test.each([
  [true, ['GET', 'PUT']],
  [false, ['GET']],
])('saves what the user chose in Telegram: %s', async (allowed, expected) => {
  window.Telegram = {
    WebApp: {
      initData: 'signed',
      isVersionAtLeast: () => true,
      requestWriteAccess: (done) => done(allowed),
    } as Partial<TelegramWebApp> as TelegramWebApp,
  }
  await open()
  await agree()
  await click('Allow')
  expect(await screen.findByText('Lesson')).toBeDefined()
  expect(methods()).toEqual(expected)
})
