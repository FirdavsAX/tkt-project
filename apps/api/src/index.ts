import { withSentry } from '@sentry/cloudflare'
import { app } from './app'
import { errorReportOptions } from './core/error-reports'
import type { Env } from './env'
import { modules } from './modules'
import { runDueJobs } from './scheduler'

export default withSentry(errorReportOptions, {
  fetch: app.fetch,
  async scheduled(controller, env) {
    await runDueJobs(
      modules.flatMap((module) => module.jobs),
      env,
      new Date(controller.scheduledTime),
    )
  },
} satisfies ExportedHandler<Env>)
