import { brand } from '@exam-prep/ui/brand'
import { ToastProvider } from '@exam-prep/ui/components'
import { createI18n } from '@exam-prep/ui/i18n'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { type ReactNode, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { I18nextProvider } from 'react-i18next'
import { createBrowserRouter, type RouteObject } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { ApiError, createApi } from './api'
import { initialLanguage, rememberLanguage } from './language'
import { buildRoutes, type Section } from './routes'
import { AppContext, endSession, type Role, type SessionSource } from './session'
import { createThemeStore, type HostTheme } from './theme'

type Router = ReturnType<typeof createBrowserRouter>

/** The program the app runs inside, when it is not a plain browser. */
export type AppHost = HostTheme & {
  languages: readonly string[]
  attachRouter(router: Router): void
}

export type AppOptions = {
  /** `import.meta.glob` output for the app's language files. */
  localeFiles: Record<string, unknown>
  features: RouteObject[]
  shell: ReactNode
  sections: readonly Section[]
  sessionSource: SessionSource
  host?: AppHost | undefined
}

const nobody: SessionSource = {
  load: async () => null,
  accessToken: () => null,
  refresh: async () => false,
}

/**
 * Development uses a made-up user until the auth feature exists, and later when
 * `VITE_FAKE_USER=true`. The bundler drops that branch from production builds.
 */
export async function pickSessionSource(
  real: SessionSource | undefined,
  fakeRoles: readonly Role[],
): Promise<SessionSource> {
  if (import.meta.env.DEV && (!real || import.meta.env.VITE_FAKE_USER === 'true')) {
    const { createFakeSession } = await import('./dev-session')
    return createFakeSession(fakeRoles)
  }
  return real ?? nobody
}

export async function startApp(options: AppOptions) {
  const { host, sessionSource: source } = options
  const theme = createThemeStore(host)

  const i18n = await createI18n({
    ...import.meta.glob('./locales/*/*.json', { eager: true, import: 'default' }),
    ...options.localeFiles,
  })
  i18n.on('languageChanged', (language) => {
    document.documentElement.lang = language
  })
  await i18n.changeLanguage(initialLanguage(host?.languages ?? navigator.languages))
  // Only a choice is remembered. A detected language may change with the browser's.
  i18n.on('languageChanged', rememberLanguage)
  document.title = brand.name

  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        // Repeating a refused request gives the same answer.
        retry: (failures, error) =>
          failures < 2 && !(error instanceof ApiError && error.status && error.status < 500),
      },
    },
  })
  const api = createApi({
    accessToken: source.accessToken,
    refresh: source.refresh,
    onSignedOut: () => endSession(queryClient),
  })

  const router = createBrowserRouter(buildRoutes(options.features, options.shell, options.sections))
  host?.attachRouter(router)

  const root = document.getElementById('root')
  if (!root) throw new Error('Missing #root element')
  createRoot(root).render(
    <StrictMode>
      <I18nextProvider i18n={i18n}>
        <QueryClientProvider client={queryClient}>
          <AppContext value={{ api, source, theme }}>
            <ToastProvider>
              <RouterProvider router={router} />
            </ToastProvider>
          </AppContext>
        </QueryClientProvider>
      </I18nextProvider>
    </StrictMode>,
  )
}
