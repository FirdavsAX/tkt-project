import '@exam-prep/ui/styles.css'
import { brand } from '@exam-prep/ui/brand'
import { createI18n } from '@exam-prep/ui/i18n'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { I18nextProvider } from 'react-i18next'
import { createBrowserRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { routes } from './routes'

const i18n = await createI18n(
  import.meta.glob('./locales/*/*.json', { eager: true, import: 'default' }),
)
const syncDocumentLanguage = () => {
  document.documentElement.lang = i18n.language
}
syncDocumentLanguage()
i18n.on('languageChanged', syncDocumentLanguage)
document.title = brand.name

const router = createBrowserRouter(routes)
const queryClient = new QueryClient()

const root = document.getElementById('root')
if (!root) throw new Error('Missing #root element')

createRoot(root).render(
  <StrictMode>
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </I18nextProvider>
  </StrictMode>,
)
