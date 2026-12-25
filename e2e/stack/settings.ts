/** Ports and made-up secrets of the local stack. Nothing here opens anything outside this machine. */
export const ports = { api: 8787, student: 5173, studio: 5174, database: 8788, telegram: 8789 }

export const studentUrl = `http://localhost:${ports.student}`
export const studioUrl = `http://localhost:${ports.studio}`
export const telegramUrl = `http://localhost:${ports.telegram}`

/** The database is dropped and created again on every start, so only a local server is accepted. */
export const databaseUrl =
  process.env.E2E_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/exam_prep_e2e'

export const adminTelegramId = 9001

export const secrets = {
  DATABASE_URL: databaseUrl,
  FILE_LINK_SECRET: 'e2e-file-link-secret-e2e-file-link-secret',
  SESSION_SECRET: 'e2e-session-secret-e2e-session-secret-00',
  TELEGRAM_BOT_TOKEN: '1234:e2e-bot-token',
  TELEGRAM_CLIENT_ID: '1234',
  TELEGRAM_CLIENT_SECRET: 'e2e-client-secret',
  WEB_REDIRECT_URIS: `${studentUrl}/login,${studioUrl}/login`,
  FIRST_ADMIN_TELEGRAM_ID: String(adminTelegramId),
}
