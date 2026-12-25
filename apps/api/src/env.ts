/** Worker bindings and secrets. Local values come from `.dev.vars`. */
export interface Env {
  /** The deployed environment. Missing in development. */
  ENVIRONMENT?: 'staging' | 'production'
  /** Where errors are reported. Set by the deploy. Not a secret. */
  SENTRY_DSN?: string
  DATABASE_URL: string
  /**
   * Private lesson files. Students reach them only through signed links. Missing while
   * the environment has no bucket: uploads are then refused.
   */
  FILES?: R2Bucket
  /** Signs file links. At least 32 characters. */
  FILE_LINK_SECRET: string
  /** Secret. Signs access and refresh tokens. Changing it signs everybody out. */
  SESSION_SECRET: string
  /** Secret. Also proves that Mini App launch data comes from Telegram. */
  TELEGRAM_BOT_TOKEN: string
  /** Web sign-in, from BotFather. */
  TELEGRAM_CLIENT_ID: string
  /** Secret. */
  TELEGRAM_CLIENT_SECRET: string
  /** Page addresses Telegram may return to after web sign-in, separated by commas. */
  WEB_REDIRECT_URIS: string
  /** The numeric Telegram ID that always gets the admin role. */
  FIRST_ADMIN_TELEGRAM_ID: string
  PUBLIC_RATE_LIMIT: RateLimit
  USER_RATE_LIMIT: RateLimit
  STRICT_RATE_LIMIT: RateLimit
}
