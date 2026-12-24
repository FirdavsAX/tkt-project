// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { act } from 'react'
import { Outlet } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { LanguageField } from './preferences'
import type { Section } from './routes'
import { endSession, useSession } from './session'
import { createTestApp } from './testing'

beforeEach(() => localStorage.clear())
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const sections: Section[] = [
  { path: '/', label: 'home' },
  { path: '/learn', label: 'learn' },
]
const shell = (
  <>
    <nav>Menu</nav>
    <Outlet />
  </>
)

function Broken(): never {
  throw new Error('broken')
}

function Login() {
  const { refetch, data } = useSession()
  return (
    <button type="button" onClick={() => refetch()}>
      {data ? data.name : 'Sign in'}
    </button>
  )
}

async function open(options: Partial<Parameters<typeof createTestApp>[0]>) {
  const app = await createTestApp({ shell, sections, ...options })
  render(app.element)
  return app
}

test('a feature takes the place of the fallback at the same path', async () => {
  const features = [{ path: '/learn', element: <h1>Catalog</h1> }]
  const { router } = await open({ features, path: '/learn' })
  expect(await screen.findByText('Catalog')).toBeDefined()
  await act(() => router.navigate('/'))
  expect(screen.getByText('This section is being prepared')).toBeDefined()
})

test('an unknown address says so and keeps the menu', async () => {
  await open({ path: '/nowhere' })
  expect(await screen.findByText('Page not found')).toBeDefined()
  expect(screen.getByText('Menu')).toBeDefined()
})

test('a screen that breaks keeps the menu', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  await open({ features: [{ path: '/learn', element: <Broken /> }], path: '/learn' })
  expect(await screen.findByText('This page could not open')).toBeDefined()
  expect(screen.getByText('Menu')).toBeDefined()
})

test('a bare route has no menu but still needs a user', async () => {
  const features = [{ path: '/exam', element: <h1>Exam</h1>, handle: { bare: true } }]
  await open({ features, path: '/exam' })
  expect(await screen.findByText('Exam')).toBeDefined()
  expect(screen.queryByText('Menu')).toBeNull()
  cleanup()
  await open({ features, path: '/exam', roles: [] })
  expect(await screen.findByText('You are signed out')).toBeDefined()
  expect(screen.queryByText('Exam')).toBeNull()
})

test('someone signed out goes to the sign-in screen and can come back', async () => {
  const features = [{ path: '/login', element: <h1>Sign in</h1>, handle: { public: true } }]
  const { router } = await open({ features, path: '/learn', roles: [] })
  expect(await screen.findByText('Sign in')).toBeDefined()
  expect(router.state.location.state.from.pathname).toBe('/learn')
})

test('an ended session closes the open screen', async () => {
  const { queryClient } = await open({ path: '/learn' })
  await screen.findByText('Menu')
  act(() => endSession(queryClient))
  expect(await screen.findByText('You are signed out')).toBeDefined()
})

test('signing in shows the app after a refetch', async () => {
  let signedIn = false
  await open({
    features: [{ path: '/login', element: <Login />, handle: { public: true } }],
    path: '/login',
    sessionSource: {
      load: async () => (signedIn ? { id: '1', name: 'Test User', roles: ['student'] } : null),
    },
  })
  signedIn = true
  fireEvent.click(await screen.findByText('Sign in'))
  expect(await screen.findByText('Test User')).toBeDefined()
})

test('a session that could not load can be retried', async () => {
  const load = vi
    .fn()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue({ id: '1', name: 'Test User', roles: ['student'] })
  await open({ sessionSource: { load } })
  fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
  expect(await screen.findByText('Menu')).toBeDefined()
})

test('the account language wins, and a new choice is saved to the account', async () => {
  const saveLanguage = vi.fn().mockRejectedValue(new Error('offline'))
  const { i18n } = await open({
    features: [{ path: '/', element: <LanguageField /> }],
    sessionSource: {
      load: async () => ({ id: '1', name: 'A', roles: ['student'], language: 'uz-Cyrl' }),
      saveLanguage,
    },
  })
  await waitFor(() => expect(i18n.language).toBe('uz-Cyrl'))
  fireEvent.change(await screen.findByRole('combobox', { name: 'Тил' }), {
    target: { value: 'en' },
  })
  expect(await screen.findByRole('combobox', { name: 'Language' })).toHaveProperty('value', 'en')
  expect(saveLanguage).toHaveBeenCalledWith('en')
  expect(await screen.findByText(/was not saved to your account/)).toBeDefined()
})
