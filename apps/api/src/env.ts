/** Worker bindings and secrets. Local values come from `.dev.vars`. */
export interface Env {
  DATABASE_URL: string
  PUBLIC_RATE_LIMIT: RateLimit
  USER_RATE_LIMIT: RateLimit
  STRICT_RATE_LIMIT: RateLimit
}
