import type { Achievements } from '@exam-prep/contracts/learning-achievements'
import { and, eq, isNotNull } from 'drizzle-orm'
import type { Database } from '../../../core/database'
import { schema } from '../../../db'
import {
  badgeProgress,
  dailyCardGoal,
  lastWeek,
  streakOf,
  studyDayOf,
} from '../domain/achievements'
import { readProgress } from '../progress/lessons'
import { countCards, readStudyDays } from '.'

const { attempts, badges, lessonProgress } = schema

/**
 * Also saves the badges the student has reached, because later changes, such as a new lesson in a
 * finished module, must not take them back.
 */
export async function readAchievements(
  db: Database,
  userId: string,
  now: Date,
): Promise<Achievements> {
  const today = studyDayOf(now)
  const { modules } = await readProgress(db, userId)
  const days = (await readStudyDays(db, [userId])).get(userId) ?? new Set<string>()
  const streak = streakOf(days, today)
  const progress = badgeProgress({
    completedLessons: await db.$count(
      lessonProgress,
      and(eq(lessonProgress.userId, userId), isNotNull(lessonProgress.completedAt)),
    ),
    submittedTests: await db.$count(
      attempts,
      and(eq(attempts.userId, userId), eq(attempts.status, 'submitted')),
    ),
    masteredLessons: modules.reduce((sum, { masteredCount }) => sum + masteredCount, 0),
    completedModules: modules.filter(
      ({ lessonCount, completedCount }) => lessonCount > 0 && completedCount === lessonCount,
    ).length,
    reviewedCards: await countCards(db, userId),
    bestStreak: streak.best,
  })

  const readEarned = async () =>
    new Map(
      (await db.select().from(badges).where(eq(badges.userId, userId))).map((badge) => [
        badge.code,
        badge.earnedAt,
      ]),
    )
  let earned = await readEarned()
  const reached = progress.filter(({ code, value, goal }) => value >= goal && !earned.has(code))
  if (reached.length > 0) {
    await db
      .insert(badges)
      .values(reached.map(({ code }) => ({ userId, code, earnedAt: now })))
      .onConflictDoNothing()
    earned = await readEarned()
  }

  return {
    streak: {
      ...streak,
      week: lastWeek(days, today),
      cardsToday: await countCards(db, userId, today),
      cardGoal: dailyCardGoal,
    },
    badges: progress.map(({ code, value, goal }) => {
      const earnedAt = earned.get(code)
      return {
        code,
        value: earnedAt ? goal : value,
        goal,
        earnedAt: earnedAt?.toISOString() ?? null,
      }
    }),
  }
}
