import { execFileSync, spawn } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { recreateDatabase, startDatabaseProxy } from './database'
import { databaseUrl, ports, secrets } from './settings'
import { startTelegram } from './telegram'

/** Starts the real API on an empty local PostgreSQL, with every migration and the seed applied. */
const folder = fileURLToPath(new URL('.', import.meta.url))
const env = { ...process.env, DATABASE_URL: databaseUrl, WRANGLER_SEND_METRICS: 'false' }

await recreateDatabase()
for (const script of ['db:migrate', 'db:seed']) {
  execFileSync('pnpm', ['--filter', '@exam-prep/api', script], { env, stdio: 'inherit' })
}
startDatabaseProxy()
startTelegram()

const lines = Object.entries(secrets).map(([name, value]) => `${name}="${value}"`)
writeFileSync(`${folder}.dev.vars`, lines.join('\n'))
const api = spawn(
  'wrangler',
  ['dev', '--config', `${folder}wrangler.jsonc`, '--port', String(ports.api)],
  { env, stdio: ['ignore', 'inherit', 'inherit'] },
)
api.on('exit', (code) => process.exit(code ?? 1))
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => api.kill(signal))
