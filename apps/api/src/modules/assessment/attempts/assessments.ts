import type {
  StudentAssessment,
  StudentAssessmentListQuery,
} from '@exam-prep/contracts/assessment-attempts'
import { and, asc, eq, isNotNull, type SQL } from 'drizzle-orm'
import type { Database } from '../../../core/database'
import { notFound } from '../../../core/errors'
import { schema } from '../../../db'
import { nextAttemptAt } from '../domain/attempt'
import { isPublishedVersion, loadCurrentAttempts } from './current'

const { assessments, assessmentVersions } = schema

async function selectTests(
  db: Database,
  userId: string,
  openModuleIds: ReadonlySet<string>,
  where: SQL | undefined,
): Promise<StudentAssessment[]> {
  const rows = await db
    .select({ assessment: assessments, version: assessmentVersions })
    .from(assessments)
    .innerJoin(assessmentVersions, isPublishedVersion)
    .where(and(eq(assessments.status, 'published'), where))
    .orderBy(asc(assessments.createdAt), asc(assessments.id))
  const currentOf = await loadCurrentAttempts(
    db,
    userId,
    rows.map(({ assessment }) => assessment.id),
  )
  const now = new Date()
  return rows.map(({ assessment, version }) => {
    const { activeAttemptId, startedAt } = currentOf(assessment.id)
    return {
      id: assessment.id,
      kind: assessment.kind,
      moduleId: assessment.moduleId,
      lessonId: assessment.lessonId,
      title: version.title,
      description: version.description,
      questionCount: version.questionCount,
      timeLimitMinutes: version.timeLimitMinutes,
      passScore: version.passScore,
      passPercent: version.passPercent,
      attemptLimit: version.attemptLimit,
      attemptWindowHours: version.attemptWindowHours,
      hasAccess: openModuleIds.has(assessment.moduleId),
      activeAttemptId,
      nextAttemptAt: nextAttemptAt(version, startedAt, now)?.toISOString() ?? null,
    }
  })
}

export const listTests = (
  db: Database,
  userId: string,
  openModuleIds: ReadonlySet<string>,
  { moduleId, kind, lessonId }: StudentAssessmentListQuery,
) =>
  selectTests(
    db,
    userId,
    openModuleIds,
    and(
      eq(assessments.moduleId, moduleId),
      kind && eq(assessments.kind, kind),
      lessonId ? eq(assessments.lessonId, lessonId) : undefined,
    ),
  )

export async function readTest(
  db: Database,
  userId: string,
  openModuleIds: ReadonlySet<string>,
  assessmentId: string,
) {
  const [test] = await selectTests(db, userId, openModuleIds, eq(assessments.id, assessmentId))
  if (!test) throw notFound()
  return test
}

/** Also for an archived test, because its open attempt may continue. A draft is not found. */
export async function findModuleId(db: Database, assessmentId: string) {
  const [test] = await db
    .select({ moduleId: assessments.moduleId })
    .from(assessments)
    .where(and(eq(assessments.id, assessmentId), isNotNull(assessments.publishedVersionId)))
  if (!test) throw notFound()
  return test.moduleId
}
