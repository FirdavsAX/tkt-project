import { captureException, type ErrorEvent, init } from '@sentry/browser'

/** Keeps the page's address without its query and hash, where Telegram puts sign-in data. */
export function cleanReport(event: ErrorEvent): ErrorEvent {
  delete event.user
  delete event.extra
  delete event.breadcrumbs
  event.request = { url: location.origin + location.pathname }
  return event
}

export function createReporter(dsn: string) {
  init({
    dsn,
    environment: import.meta.env.VITE_ENVIRONMENT,
    maxBreadcrumbs: 0,
    dataCollection: { userInfo: false, httpBodies: [], urlQueryParams: false },
    beforeSend: cleanReport,
  })
  return captureException
}
