import { and, eq, inArray, not, or, sql } from 'drizzle-orm'
import type { Database } from '../../../core/database'
import { schema } from '../../../db'

const { assessments, assessmentVersions, attempts } = schema

/** Only the database's clock decides. In a transaction it is the time the request arrived. */
export const isOverdue = sql<boolean>`coalesce(${attempts.deadlineAt} <= now(), false)`

export const isPublishedVersion = eq(assessmentVersions.id, assessments.publishedVersionId)

/** The student's open attempts at these tests, and those that count towards the limit. */
export async function loadCurrentAttempts(db: Database, userId: string, assessmentIds: string[]) {
  const isOpen = and(eq(attempts.status, 'in_progress'), not(isOverdue))
  const rows = await db
    .select({
      id: attempts.id,
      assessmentId: attempts.assessmentId,
      startedAt: attempts.startedAt,
      isOpen: sql<boolean>`${isOpen}`,
    })
    .from(attempts)
    .innerJoin(assessments, eq(assessments.id, attempts.assessmentId))
    .innerJoin(assessmentVersions, isPublishedVersion)
    .where(
      and(
        eq(attempts.userId, userId),
        inArray(attempts.assessmentId, assessmentIds),
        or(
          isOpen,
          sql`${attempts.startedAt} > now() - make_interval(hours => ${assessmentVersions.attemptWindowHours})`,
        ),
      ),
    )
  return (assessmentId: string) => {
    const own = rows.filter((row) => row.assessmentId === assessmentId)
    return {
      activeAttemptId: own.find((row) => row.isOpen)?.id ?? null,
      startedAt: own.map((row) => row.startedAt),
    }
  }
}
