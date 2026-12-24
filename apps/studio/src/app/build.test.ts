import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'

// Vite decides what is a production build by NODE_ENV, which is "test" here.
beforeAll(() => void vi.stubEnv('NODE_ENV', 'production'))
afterAll(() => void vi.unstubAllEnvs())

test('the fake user is not in a production build', async () => {
  const { build } = await import('vite')
  const result = await build({
    root: fileURLToPath(new URL('../..', import.meta.url)),
    logLevel: 'silent',
    build: { write: false },
  })
  const files = [result].flat().flatMap((bundle) => ('output' in bundle ? bundle.output : []))
  const code = files.map((file) => (file.type === 'chunk' ? file.code : '')).join('\n')
  expect(code).toContain('Missing #root element')
  expect(code).not.toContain('fake-user')
}, 60_000)
