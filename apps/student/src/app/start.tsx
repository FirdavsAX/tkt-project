import '@exam-prep/ui/styles.css'
import './theme.css'
import './shell.css'
import { pickSessionSource, type SessionSource, startApp } from '@exam-prep/app-core'
import { routes } from '../routes'
import { Shell } from './Shell'
import { sections } from './sections'
import { loadTelegram, telegramHost } from './telegram'

const [realSession] = Object.values(
  import.meta.glob<SessionSource>('../features/auth/session.ts', {
    eager: true,
    import: 'sessionSource',
  }),
)

const telegram = await loadTelegram()

await startApp({
  localeFiles: import.meta.glob('../locales/*/*.json', { eager: true, import: 'default' }),
  features: routes,
  shell: <Shell />,
  sections,
  sessionSource: await pickSessionSource(realSession, ['student']),
  host:
    telegram &&
    telegramHost(
      telegram,
      sections.map((section) => section.path),
    ),
})
