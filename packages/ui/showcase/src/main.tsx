import '../../src/styles.css'
import './showcase.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { I18nextProvider } from 'react-i18next'
import { ToastProvider } from '../../src/components'
import { createI18n } from '../../src/i18n'
import { Showcase } from './Showcase'

const i18n = await createI18n(
  import.meta.glob('./locales/*/*.json', { eager: true, import: 'default' }),
)
i18n.on('languageChanged', (language) => {
  document.documentElement.lang = language
})

const root = document.getElementById('root')
if (!root) throw new Error('Missing #root element')

createRoot(root).render(
  <StrictMode>
    <I18nextProvider i18n={i18n}>
      <ToastProvider>
        <Showcase />
      </ToastProvider>
    </I18nextProvider>
  </StrictMode>,
)
