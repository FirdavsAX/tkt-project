import '@exam-prep/ui/styles.css'
import './shell.css'
import { pickSessionSource, type SessionSource, startApp } from '@exam-prep/app-core'
import { routes } from '../routes'
import { Shell } from './Shell'
import { sections, staffRoles } from './sections'

const [realSession] = Object.values(
  import.meta.glob<SessionSource>('../features/auth/session.ts', {
    eager: true,
    import: 'sessionSource',
  }),
)

await startApp({
  localeFiles: import.meta.glob('../locales/*/*.json', { eager: true, import: 'default' }),
  features: routes,
  shell: <Shell />,
  sections,
  sessionSource: await pickSessionSource(realSession, staffRoles),
})
