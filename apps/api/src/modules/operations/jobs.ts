import { withDatabase } from '../../core/database'
import { deleteExpiredKeys } from '../../core/idempotency'
import type { ScheduledJob } from '../../module'

export const jobs: ScheduledJob[] = [
  {
    name: 'delete-expired-idempotency-keys',
    // Night in Tashkent.
    isDue: (scheduledAt) => scheduledAt.getUTCHours() === 22,
    run: (env) => withDatabase(env, deleteExpiredKeys),
  },
]
