import { ToastProvider } from '@exam-prep/ui/components'
import { createI18n } from '@exam-prep/ui/i18n'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { I18nextProvider } from 'react-i18next'
import { createMemoryRouter, type RouteObject, RouterProvider } from 'react-router'
import { createApi } from './api'
import { buildRoutes, type Section } from './routes'
import { AppContext, endSession, type Role, type SessionSource } from './session'
import { createThemeStore } from './theme'

type TestAppOptions = {
  shell: ReactNode
  sections: readonly Section[]
  features?: RouteObject[]
  /** Someone with these roles is signed in, or nobody when the list is empty. */
  roles?: readonly Role[]
  sessionSource?: Partial<SessionSource>
  localeFiles?: Record<string, unknown>
  path?: string
}

/** The whole app in English with a memory router, for tests only. Returns what to render. */
export async function createTestApp(options: TestAppOptions) {
  const { roles = ['student'] } = options
  const source: SessionSource = {
    load: async () => (roles.length > 0 ? { id: 'test', name: 'Test User', roles } : null),
    accessToken: () => null,
    refresh: async () => false,
    ...options.sessionSource,
  }
  const i18n = await createI18n({
    ...import.meta.glob('./locales/*/*.json', { eager: true, import: 'default' }),
    ...options.localeFiles,
  })
  await i18n.changeLanguage('en')
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter(
    buildRoutes(options.features ?? [], options.shell, options.sections),
    { initialEntries: [options.path ?? '/'] },
  )
  const api = createApi({ ...source, onSignedOut: () => endSession(queryClient) })
  const element = (
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <AppContext value={{ api, source, theme: createThemeStore() }}>
          <ToastProvider>
            <RouterProvider router={router} />
          </ToastProvider>
        </AppContext>
      </QueryClientProvider>
    </I18nextProvider>
  )
  return { element, router, i18n, queryClient }
}
