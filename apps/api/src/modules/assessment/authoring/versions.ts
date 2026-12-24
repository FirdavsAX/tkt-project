import type { AssessmentCheck, BlueprintRule } from '@exam-prep/contracts/assessment-authoring'
import { and, asc, eq, inArray, isNotNull, notInArray, sql } from 'drizzle-orm'
import type { Database } from '../../../core/database'
import { schema } from '../../../db'
import { checkVersion } from '../domain/check'
import { drawQuestions, type Random } from '../domain/draw'
import { authoringError } from './errors'

const { assessmentVersionQuestions, blueprintRules, questions, questionVersions } = schema

export type AssessmentRow = typeof schema.assessments.$inferSelect
export type VersionRow = typeof schema.assessmentVersions.$inferSelect

/** The questions in order, each with its published version or, without one, its newest. */
export function loadQuestions(db: Database, versionId: string) {
  return db
    .select({ question: questions, version: questionVersions })
    .from(assessmentVersionQuestions)
    .innerJoin(questions, eq(questions.id, assessmentVersionQuestions.questionId))
    .innerJoin(
      questionVersions,
      sql`${questionVersions.id} = coalesce(${questions.publishedVersionId}, (
        select v.id from question_versions v
        where v.question_id = ${questions.id} order by v.version_number desc limit 1
      ))`,
    )
    .where(eq(assessmentVersionQuestions.assessmentVersionId, versionId))
    .orderBy(asc(assessmentVersionQuestions.position))
}

export function loadBlueprint(db: Database, versionId: string): Promise<BlueprintRule[]> {
  return db
    .select({
      topicId: blueprintRules.topicId,
      difficulty: blueprintRules.difficulty,
      questionCount: blueprintRules.questionCount,
    })
    .from(blueprintRules)
    .innerJoin(schema.topics, eq(schema.topics.id, blueprintRules.topicId))
    .where(eq(blueprintRules.assessmentVersionId, versionId))
    .orderBy(
      asc(schema.topics.position),
      asc(blueprintRules.topicId),
      asc(blueprintRules.difficulty),
    )
}

export async function checkSavedVersion(
  db: Database,
  assessment: AssessmentRow,
  version: VersionRow,
): Promise<AssessmentCheck> {
  const rows = await loadQuestions(db, version.id)
  const setIds = [...new Set(rows.flatMap(({ question }) => question.setId ?? []))]
  const missing = await db
    .select({ id: questions.id })
    .from(questions)
    .where(
      and(
        inArray(questions.setId, setIds),
        isNotNull(questions.publishedVersionId),
        notInArray(
          questions.id,
          rows.map(({ question }) => question.id),
        ),
      ),
    )
  return checkVersion({
    kind: assessment.kind,
    questionCount: version.questionCount,
    timeLimitMinutes: version.timeLimitMinutes,
    blueprint: await loadBlueprint(db, version.id),
    questions: rows.map(({ question, version: { topicId, difficulty } }) => ({
      id: question.id,
      setId: question.setId,
      topicId,
      difficulty,
      isPublished: question.status === 'published',
      isInModule: question.moduleId === assessment.moduleId,
    })),
    missingSetQuestionIds: missing.map(({ id }) => id),
  })
}

/**
 * The questions of one attempt, in order, each in the version published now. A question archived
 * after the test was published stays in it until the methodist publishes the test again.
 */
export async function drawForAttempt(
  db: Database,
  assessmentVersionId: string,
  random: Random = Math.random,
) {
  const rows = await loadQuestions(db, assessmentVersionId)
  const blueprint = await loadBlueprint(db, assessmentVersionId)
  const published = rows.filter(({ question }) => question.publishedVersionId !== null)
  const drawn = drawQuestions(
    published.map(({ question, version }) => ({
      id: question.id,
      setId: question.setId,
      topicId: version.topicId,
      difficulty: version.difficulty,
      question,
      version,
    })),
    blueprint,
    random,
  )
  const lacksQuestions = blueprint.length === 0 && published.length < rows.length
  if (!drawn || drawn.length === 0 || lacksQuestions) {
    throw authoringError(409, 'questions_unavailable', 'The questions cannot fill this test')
  }
  return drawn.map(({ question, version }) => ({ question, version }))
}
