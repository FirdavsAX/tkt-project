import type { CloudflareOptions, ErrorEvent } from '@sentry/cloudflare'
import type { Env } from '../env'

/**
 * Keeps what locates the bug and drops what could identify a person or open an account. A failed
 * query repeats its parameters in the message, and an address can carry a signed file link.
 */
export function cleanReport(event: ErrorEvent): ErrorEvent {
  const { request } = event
  delete event.user
  delete event.extra
  delete event.breadcrumbs
  delete event.request
  if (request?.url && URL.canParse(request.url)) {
    const { origin, pathname } = new URL(request.url)
    event.request = { url: origin + pathname, ...(request.method && { method: request.method }) }
  }
  for (const exception of event.exception?.values ?? []) {
    exception.value = exception.value?.replace(/\nparams:[\s\S]*/, '') ?? ''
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
