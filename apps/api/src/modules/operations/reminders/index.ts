import { and, eq, inArray, isNull, lt, notExists, or, sql } from 'drizzle-orm'
import type { Database } from '../../../core/database'
import type { Message } from '../../../core/services'
import { schema } from '../../../db'
import type { Env } from '../../../env'
import { readStudyDays, studyDays } from '../../learning/achievements'
import { dailyCardGoal, streakOf, studyDayOf } from '../../learning/domain/achievements'
import { botMessages } from '../notifications'

const { notificationSettings, users } = schema

/** One run may make 50 outside calls on the free plan (docs/decisions/01). */
const batchSize = 40
/** Telegram and the database are asked for a few students at a time. */
const parallel = 5

const notRemindedOn = (day: string) =>
  or(isNull(notificationSettings.lastRemindedOn), lt(notificationSettings.lastRemindedOn, day))

/**
 * Marks the day before anything is sent, so a failed or repeated run never writes twice. Those who
 * have waited longest for a reminder come first.
 */
async function claimStudents(db: Database, today: string) {
  const days = studyDays(db)
  const waiting = db
    .select({ userId: notificationSettings.userId })
    .from(notificationSettings)
    .innerJoin(users, eq(users.id, notificationSettings.userId))
    .where(
      and(
        eq(notificationSettings.botAllowed, true),
        eq(notificationSettings.remindersEnabled, true),
        isNull(users.deletedAt),
        notRemindedOn(today),
        notExists(
          db
            .select({ day: days.day })
            .from(days)
            .where(and(eq(days.userId, notificationSettings.userId), eq(days.day, today))),
        ),
      ),
    )
    .orderBy(
      sql`${notificationSettings.lastRemindedOn} asc nulls first`,
      notificationSettings.userId,
    )
    .limit(batchSize)
  const claimed = await db
    .update(notificationSettings)
    .set({ lastRemindedOn: today })
    .where(and(inArray(notificationSettings.userId, waiting), notRemindedOn(today)))
    .returning({ userId: notificationSettings.userId })
  return claimed.map(({ userId }) => userId)
}

/** Reminds students who asked for it and have not studied today. */
export async function sendReminders(env: Env, db: Database, now: Date) {
  const today = studyDayOf(now)
  const userIds = await claimStudents(db, today)
  const studied = await readStudyDays(db, userIds)

  const messages = userIds.map((userId): Message => {
    const { current } = streakOf(studied.get(userId) ?? new Set(), today)
    return current > 0
      ? { userId, template: 'reminder_streak', params: { days: current, cards: dailyCardGoal } }
      : { userId, template: 'reminder', params: { cards: dailyCardGoal } }
  })
  const failures: unknown[] = []
  for (let start = 0; start < messages.length; start += parallel) {
    const results = await Promise.allSettled(
      messages
        .slice(start, start + parallel)
        .map((message) => botMessages.send({ env, db }, message)),
    )
    for (const result of results) if (result.status === 'rejected') failures.push(result.reason)
  }
  if (failures.length > 0) {
    throw new AggregateError(failures, `${failures.length} reminders were not sent`)
  }
}
