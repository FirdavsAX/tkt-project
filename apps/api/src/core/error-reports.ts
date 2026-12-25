import type { CloudflareOptions, ErrorEvent, EventHint } from '@sentry/cloudflare'
import type { Env } from '../env'

/** Finds PostgreSQL errors, also inside other errors. They can quote the rejected value. */
function databaseMessages(error: unknown): Map<string, string> {
  if (!(error instanceof Error)) return new Map()
  const { code, constraint } = error as { code?: unknown; constraint?: unknown }
  const inner = [error.cause, ...(error instanceof AggregateError ? error.errors : [])]
  const found = new Map(inner.flatMap((nested) => [...databaseMessages(nested)]))
  // PostgreSQL codes have five characters, for example 23505.
  if (typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code)) {
    found.set(error.message, ['Database error', code, constraint].filter(Boolean).join(' '))
  }
  return found
}

/**
 * Keeps what locates the bug and drops what could identify a person or open an account. A failed
 * query repeats its parameters in the message, and an address can carry a signed file link.
 */
export function cleanReport(event: ErrorEvent, hint: EventHint): ErrorEvent {
  const { request } = event
  delete event.user
  delete event.extra
  delete event.breadcrumbs
  delete event.request
  if (request?.url && URL.canParse(request.url)) {
    const { origin, pathname } = new URL(request.url)
    event.request = { url: origin + pathname, ...(request.method && { method: request.method }) }
  }
  const replacements = databaseMessages(hint.originalException)
  for (const exception of event.exception?.values ?? []) {
    const value = exception.value ?? ''
    exception.value = replacements.get(value) ?? value.replace(/\nparams:[\s\S]*/, '')
    for (const frame of exception.stacktrace?.frames ?? []) delete frame.vars
  }
  return event
}

/** Without an address nothing is sent, which is the case in development. */
export const errorReportOptions = (env: Env): CloudflareOptions => ({
  dsn: env.SENTRY_DSN || undefined,
  environment: env.ENVIRONMENT ?? 'development',
  // Breadcrumbs would record the Telegram address, which contains the bot token.
  maxBreadcrumbs: 0,
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: { request: false, response: false },
    httpBodies: [],
    urlQueryParams: false,
    databaseQueryData: false,
  },
  beforeSend: cleanReport,
})
