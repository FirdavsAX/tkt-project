import type { Env } from './env'
import type { ScheduledJob } from './module'

/** Runs every due job. One failing job does not stop the others, but the whole run is reported as failed. */
export async function runDueJobs(jobs: ScheduledJob[], env: Env, scheduledAt: Date) {
  const due = jobs.filter((job) => job.isDue(scheduledAt))
  const results = await Promise.allSettled(due.map(async (job) => job.run(env, scheduledAt)))
  const failures = results.flatMap((result, index) =>
    result.status === 'rejected'
      ? [new Error(`Job ${due[index]?.name} failed`, { cause: result.reason })]
      : [],
  )
  if (failures.length > 0) throw new AggregateError(failures, 'Scheduled jobs failed')
}
