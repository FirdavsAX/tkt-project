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

/** The published version of a question or, without one, its newest. */
const isShownVersion = sql`${questionVersions.id} = coalesce(${questions.publishedVersionId}, (
  select v.id from question_versions v
  where v.question_id = ${questions.id} order by v.version_number desc limit 1
))`

/** The questions in order, each in the version `isShownVersion` names. */
export function loadQuestions(db: Database, versionId: string) {
  return db
    .select({ question: questions, version: questionVersions })
    .from(assessmentVersionQuestions)
    .innerJoin(questions, eq(questions.id, assessmentVersionQuestions.questionId))
    .innerJoin(questionVersions, isShownVersion)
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

interface DrawnRow {
  question: { id: string; setId: string | null; publishedVersionId: string | null }
  version: Pick<typeof questionVersions.$inferSelect, 'id' | 'topicId' | 'difficulty'>
}

async function draw<Row extends DrawnRow>(
  db: Database,
  assessmentVersionId: string,
  rows: Row[],
  random: Random,
) {
  const blueprint = await loadBlueprint(db, assessmentVersionId)
  const published = rows.filter(({ question }) => question.publishedVersionId !== null)
  const drawn = drawQuestions(
    published.map((row) => ({
      id: row.question.id,
      setId: row.question.setId,
      topicId: row.version.topicId,
      difficulty: row.version.difficulty,
      row,
    })),
    blueprint,
    random,
  )
  const lacksQuestions = blueprint.length === 0 && published.length < rows.length
  if (!drawn || drawn.length === 0 || lacksQuestions) {
    throw authoringError(409, 'questions_unavailable', 'The questions cannot fill this test')
  }
  return drawn.map(({ row }) => row)
}

/** What `drawForAttempt` could give, with the text of the questions. */
export async function drawForPreview(db: Database, assessmentVersionId: string) {
  return draw(db, assessmentVersionId, await loadQuestions(db, assessmentVersionId), Math.random)
}

/**
 * The questions of one attempt, in order, each in the version published now. A question archived
 * after the test was published stays in it until the methodist publishes the test again.
 *
 * Reads no text: a pool may hold a thousand questions, and a Worker has little time for them.
 */
export async function drawForAttempt(
  db: Database,
  assessmentVersionId: string,
  random: Random = Math.random,
) {
  const rows = await db
    .select({
      question: {
        id: questions.id,
        setId: questions.setId,
        publishedVersionId: questions.publishedVersionId,
      },
      version: {
        id: questionVersions.id,
        topicId: questionVersions.topicId,
        difficulty: questionVersions.difficulty,
      },
    })
    .from(assessmentVersionQuestions)
    .innerJoin(questions, eq(questions.id, assessmentVersionQuestions.questionId))
    .innerJoin(questionVersions, isShownVersion)
    .where(eq(assessmentVersionQuestions.assessmentVersionId, assessmentVersionId))
    .orderBy(asc(assessmentVersionQuestions.position))
  return draw(db, assessmentVersionId, rows, random)
}
