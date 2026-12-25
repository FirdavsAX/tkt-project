import { withDatabase } from '../../core/database'
import type { ScheduledJob } from '../../module'
import { closeExpiredRequests } from './requests'

export const jobs: ScheduledJob[] = [
  {
    name: 'close-expired-purchase-requests',
    // Night in Tashkent, together with the other daily jobs, so the database wakes up once.
    isDue: (scheduledAt) => scheduledAt.getUTCHours() === 22,
    run: (env) => withDatabase(env, closeExpiredRequests),
  },
]
