import type { MistakeList, MistakeListQuery } from '@exam-prep/contracts/learning-progress'
import { and, asc, desc, eq, inArray, isNotNull, ne, sql } from 'drizzle-orm'
import type { Database } from '../../../core/database'
import { schema } from '../../../db'
import { closeOverdue } from '../../assessment/attempts'
import { isNotBeingAnswered } from '../data/open-questions'

const { answers, assessments, attemptQuestions, attempts, questions, questionVersions } = schema

/** Every answer the student gave in a closed attempt. `recency` is 1 for the last one. */
function selectAnswers(db: Database, userId: string) {
  const isWrong = ne(answers.optionKey, questionVersions.correctOptionKey)
  return db
    .select({
      questionId: questionVersions.questionId,
      versionId: sql<string>`${questionVersions.id}`.as('version_id'),
      moduleId: assessments.moduleId,
      attemptId: sql<string>`${attempts.id}`.as('attempt_id'),
      closedAt: attempts.closedAt,
      optionKey: answers.optionKey,
      isWrong: sql<boolean>`${isWrong}`.as('is_wrong'),
      wrongCount: sql`count(*) filter (where ${isWrong})
        over (partition by ${questionVersions.questionId})`
        .mapWith(Number)
        .as('wrong_count'),
      recency: sql`row_number() over (
        partition by ${questionVersions.questionId}
        order by ${attempts.closedAt} desc, ${attempts.startedAt} desc, ${attempts.id} desc
      )`
        .mapWith(Number)
        .as('recency'),
    })
    .from(attempts)
    .innerJoin(assessments, eq(assessments.id, attempts.assessmentId))
    .innerJoin(attemptQuestions, eq(attemptQuestions.attemptId, attempts.id))
    .innerJoin(questionVersions, eq(questionVersions.id, attemptQuestions.questionVersionId))
    .innerJoin(answers, eq(answers.attemptQuestionId, attemptQuestions.id))
    .where(and(eq(attempts.userId, userId), isNotNull(attempts.closedAt)))
    .as('given')
}

/** From open modules only, because the questions and their answers are paid content. */
export async function listMistakes(
  db: Database,
  userId: string,
  open: ReadonlySet<string>,
  { moduleId, limit, offset }: MistakeListQuery,
): Promise<MistakeList> {
  await closeOverdue(db, userId)
  const given = selectAnswers(db, userId)
  const select = () =>
    db
      .select({
        given: {
          moduleId: given.moduleId,
          attemptId: given.attemptId,
          closedAt: given.closedAt,
          optionKey: given.optionKey,
          wrongCount: given.wrongCount,
        },
        version: questionVersions,
        type: questions.type,
      })
      .from(given)
      .innerJoin(questionVersions, eq(questionVersions.id, given.versionId))
      .innerJoin(questions, eq(questions.id, given.questionId))
      .where(
        and(
          eq(given.recency, 1),
          eq(given.isWrong, true),
          inArray(given.moduleId, [...open]),
          moduleId ? eq(given.moduleId, moduleId) : undefined,
          isNotBeingAnswered(userId, questions.id),
        ),
      )
      .$dynamic()
  const total = await db.$count(select().as('mistakes'))
  const rows = await select()
    .orderBy(desc(given.closedAt), asc(questions.id))
    .limit(limit)
    .offset(offset)
  return {
    total,
    mistakes: rows.map(({ given: last, version, type }) => ({
      questionId: version.questionId,
      moduleId: last.moduleId,
      topicId: version.topicId,
      attemptId: last.attemptId,
      type,
      instruction: version.instruction,
      prompt: version.prompt,
      options: version.options,
      selectedOptionKey: last.optionKey,
      // The database keeps both filled in a published version.
      correctOptionKey: version.correctOptionKey ?? '',
      explanation: version.explanation ?? '',
      wrongCount: last.wrongCount,
      lastWrongAt: last.closedAt?.toISOString() ?? '',
    })),
  }
}
