import { defineConfig } from '@playwright/test'
import { ports } from './stack/settings'

const web = (app: 'student' | 'studio') => ({
  // The production build. Its preview server sends `/v1` to the API like the deployed one.
  command: `pnpm --filter @exam-prep/${app} exec sh -c "vite build && vite preview --port ${ports[app]} --strictPort"`,
  url: `http://localhost:${ports[app]}`,
  timeout: 120_000,
})

export default defineConfig({
  testDir: 'tests',
  forbidOnly: !!process.env.CI,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: 3,
  reporter: 'list',
  use: {
    actionTimeout: 10_000,
    navigationTimeout: 20_000,
    locale: 'en-US',
    timezoneId: 'Asia/Tashkent',
    screenshot: 'only-on-failure',
  },
  webServer: [
    { command: 'pnpm stack', url: `http://localhost:${ports.api}/health`, timeout: 120_000 },
    web('student'),
    web('studio'),
  ],
})
