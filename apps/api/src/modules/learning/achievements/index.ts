import { and, eq, inArray, isNotNull, type SQL, sql } from 'drizzle-orm'
import { type AnyPgColumn, union } from 'drizzle-orm/pg-core'
import type { Database } from '../../../core/database'
import { schema } from '../../../db'
import { dailyCardGoal, studyDayOf, studyTimeZone } from '../domain/achievements'

const { attempts, lessonProgress, streakDays } = schema

const dayOf = (moment: AnyPgColumn) =>
  sql<string>`(${moment} at time zone ${sql.raw(`'${studyTimeZone}'`)})::date::text`.as('day')

/**
 * Every day that counts: a finished lesson, a submitted test or enough cards. Lessons and tests keep
 * their own times, so only cards are counted in `streak_days`. Opening the app leaves nothing here.
 */
export const studyDays = (db: Database) =>
  union(
    db
      .select({ userId: lessonProgress.userId, day: dayOf(lessonProgress.completedAt) })
      .from(lessonProgress)
      .where(isNotNull(lessonProgress.completedAt)),
    db
      .select({ userId: attempts.userId, day: dayOf(attempts.closedAt) })
      .from(attempts)
      .where(eq(attempts.status, 'submitted')),
    db
      .select({ userId: streakDays.userId, day: sql<string>`${streakDays.day}::text`.as('day') })
      .from(streakDays)
      .where(isNotNull(streakDays.qualifiedAt)),
  ).as('study_days')

/** The counted days of each student. Students without any are left out. */
export async function readStudyDays(db: Database, userIds: string[]) {
  const found = new Map<string, Set<string>>()
  if (userIds.length === 0) return found
  const days = studyDays(db)
  for (const { userId, day } of await db.select().from(days).where(inArray(days.userId, userIds))) {
    found.set(userId, (found.get(userId) ?? new Set()).add(day))
  }
  return found
}

export async function countCards(db: Database, userId: string, day?: string) {
  const [row] = await db
    .select({ cards: sql`coalesce(sum(${streakDays.cardsReviewed}), 0)`.mapWith(Number) })
    .from(streakDays)
    .where(and(eq(streakDays.userId, userId), day ? eq(streakDays.day, day) : undefined))
  return row?.cards ?? 0
}

/** Counts a card once a day, so pressing Again on the same one does not fill the day. */
export async function countReview(
  tx: Database,
  userId: string,
  { lastReviewedAt, now }: { lastReviewedAt: Date | null; now: Date },
) {
  const day = studyDayOf(now)
  if (lastReviewedAt && studyDayOf(lastReviewedAt) === day) return
  const reached = (cards: SQL | number) =>
    sql`case when ${cards} >= ${dailyCardGoal} then ${now.toISOString()}::timestamptz end`
  await tx
    .insert(streakDays)
    .values({ userId, day, cardsReviewed: 1, qualifiedAt: reached(1) })
    .onConflictDoUpdate({
      target: [streakDays.userId, streakDays.day],
      set: {
        cardsReviewed: sql`${streakDays.cardsReviewed} + 1`,
        qualifiedAt: sql`coalesce(${streakDays.qualifiedAt}, ${reached(sql`${streakDays.cardsReviewed} + 1`)})`,
      },
    })
}
