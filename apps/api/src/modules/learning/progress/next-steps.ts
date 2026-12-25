import type { NextStep } from '@exam-prep/contracts/learning-progress'
import { and, desc, eq, inArray, isNotNull, max } from 'drizzle-orm'
import type { Database } from '../../../core/database'
import { schema } from '../../../db'
import { closeOverdue, readTest } from '../../assessment/attempts'
import { nextSteps } from '../domain/progress'
import { listDueCards } from '../flashcards'
import { loadLessons } from './lessons'

const { assessments, attempts } = schema

type Lessons = Awaited<ReturnType<typeof loadLessons>>

/** The last taken lesson test below the mastery level that the student may start now. */
async function findRetake(
  db: Database,
  userId: string,
  open: ReadonlySet<string>,
  lessons: Lessons,
): Promise<Extract<NextStep, { type: 'retake_test' }> | null> {
  const weak = new Map(
    lessons.flatMap(({ id, mastery }) => {
      const isWeak = mastery && !mastery.isMastered && mastery.bestPercent !== null
      return isWeak ? [[id, { ...mastery, bestPercent: mastery.bestPercent ?? 0 }] as const] : []
    }),
  )
  if (weak.size === 0 || open.size === 0) return null
  const taken = await db
    .select({ id: assessments.id })
    .from(attempts)
    .innerJoin(assessments, eq(assessments.id, attempts.assessmentId))
    .where(
      and(
        eq(attempts.userId, userId),
        isNotNull(attempts.closedAt),
        eq(assessments.kind, 'practice'),
        eq(assessments.status, 'published'),
        inArray(assessments.lessonId, [...weak.keys()]),
        inArray(assessments.moduleId, [...open]),
      ),
    )
    .groupBy(assessments.id)
    .orderBy(desc(max(attempts.closedAt)), assessments.id)
  for (const { id } of taken) {
    const { lessonId, moduleId, title, nextAttemptAt } = await readTest(db, userId, open, id)
    const mastery = lessonId && weak.get(lessonId)
    if (!mastery || nextAttemptAt) continue
    const { bestPercent, masteryPercent } = mastery
    return {
      type: 'retake_test',
      assessmentId: id,
      lessonId,
      moduleId,
      title,
      bestPercent,
      masteryPercent,
    }
  }
  return null
}

export async function readNextSteps(
  db: Database,
  userId: string,
  open: ReadonlySet<string>,
): Promise<NextStep[]> {
  await closeOverdue(db, userId)
  const lessons = await loadLessons(db, userId)
  const retake = await findRetake(db, userId, open, lessons)
  const { total } = await listDueCards(db, userId, open, { limit: 1 })
  return nextSteps(lessons, retake, total, open)
}
