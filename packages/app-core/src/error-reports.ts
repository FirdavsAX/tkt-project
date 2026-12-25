const dsn: string | undefined = import.meta.env.VITE_SENTRY_DSN

// Loaded on the side, so it never delays the first screen. Uncaught errors are reported by itself.
const reporter = dsn
  ? import('./error-reporter').then(({ createReporter }) => createReporter(dsn))
  : undefined
// The app works the same when a browser extension blocks the reports.
reporter?.catch(() => {})

/** For errors the app handles itself, such as a screen that breaks. */
export function reportError(error: unknown) {
  console.error(error)
  reporter?.then((capture) => capture(error)).catch(() => {})
}
