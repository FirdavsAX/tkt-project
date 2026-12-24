/** Worker bindings and secrets. Local values come from `.dev.vars`. */
export interface Env {
  DATABASE_URL: string
  /** Private lesson files. Students reach them only through signed links. */
  FILES: R2Bucket
  /** Signs file links. At least 32 characters. */
  FILE_LINK_SECRET: string
  PUBLIC_RATE_LIMIT: RateLimit
  USER_RATE_LIMIT: RateLimit
  STRICT_RATE_LIMIT: RateLimit
}
