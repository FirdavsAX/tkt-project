import { withDatabase } from '../../core/database'
import { deleteExpiredKeys } from '../../core/idempotency'
import type { ScheduledJob } from '../../module'
import { sendReminders } from './reminders'

export const jobs: ScheduledJob[] = [
  {
    name: 'delete-expired-idempotency-keys',
    // Night in Tashkent.
    isDue: (scheduledAt) => scheduledAt.getUTCHours() === 22,
    run: (env) => withDatabase(env, deleteExpiredKeys),
  },
  {
    name: 'send-study-reminders',
    // 19:00, 20:00 and 21:00 in Tashkent. Each run takes the next group of students.
    isDue: (scheduledAt) => [14, 15, 16].includes(scheduledAt.getUTCHours()),
    run: (env, scheduledAt) => withDatabase(env, (db) => sendReminders(env, db, scheduledAt)),
  },
]
