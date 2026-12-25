import type {
  Attempt,
  AttemptList,
  AttemptListQuery,
  AttemptSummary,
} from '@exam-prep/contracts/assessment-attempts'
import { and, asc, count, desc, eq, not, type SQL, sql } from 'drizzle-orm'
import type { Database } from '../../../core/database'
import { notFound } from '../../../core/errors'
import { schema } from '../../../db'
import { isOverdue } from './current'
import { closeOverdue } from './lifecycle'

const {
  answers,
  assessments,
  assessmentVersions,
  attemptQuestions,
  attempts,
  questions,
  questionVersions,
  results,
  topics,
} = schema

async function selectAttempts(
  db: Database,
  where: SQL | undefined,
  page: { limit: number; offset: number },
): Promise<AttemptSummary[]> {
  const rows = await db
    .select({
      attempt: attempts,
      moduleId: assessments.moduleId,
      title: assessmentVersions.title,
      passScore: assessmentVersions.passScore,
      passPercent: assessmentVersions.passPercent,
      result: { score: results.score, maxScore: results.maxScore, passed: results.passed },
    })
    .from(attempts)
    .innerJoin(assessments, eq(assessments.id, attempts.assessmentId))
    .innerJoin(assessmentVersions, eq(assessmentVersions.id, attempts.assessmentVersionId))
    .leftJoin(results, eq(results.attemptId, attempts.id))
    .where(where)
    .orderBy(desc(attempts.startedAt), desc(attempts.id))
    .limit(page.limit)
    .offset(page.offset)
  return rows.map(({ attempt, result, ...test }) => ({
    ...test,
    id: attempt.id,
    assessmentId: attempt.assessmentId,
    kind: attempt.kind,
    status: attempt.status,
    startedAt: attempt.startedAt.toISOString(),
    deadlineAt: attempt.deadlineAt?.toISOString() ?? null,
    closedAt: attempt.closedAt?.toISOString() ?? null,
    result,
  }))
}

export async function listAttempts(
  db: Database,
  userId: string,
  { moduleId, assessmentId, ...page }: AttemptListQuery,
): Promise<AttemptList> {
  await closeOverdue(db, userId)
  const where = and(
    eq(attempts.userId, userId),
    assessmentId ? eq(attempts.assessmentId, assessmentId) : undefined,
    moduleId ? eq(assessments.moduleId, moduleId) : undefined,
  )
  const [counted] = await db
    .select({ total: count() })
    .from(attempts)
    .innerJoin(assessments, eq(assessments.id, attempts.assessmentId))
    .where(where)
  return { attempts: await selectAttempts(db, where, page), total: counted?.total ?? 0 }
}

/** Without questions, so it may be shown after access ends. Someone else's attempt is not found. */
export async function readSummary(db: Database, userId: string, attemptId: string) {
  await closeOverdue(db, userId)
  const isOwn = and(eq(attempts.id, attemptId), eq(attempts.userId, userId))
  const [summary] = await selectAttempts(db, isOwn, { limit: 1, offset: 0 })
  if (!summary) throw notFound()
  return summary
}

/** What the student may see at any time. The correct answer must never be added here. */
const loadQuestions = (db: Database, attemptId: string) =>
  db
    .select({
      id: attemptQuestions.id,
      questionId: questions.id,
      questionVersionId: questionVersions.id,
      type: questions.type,
      setId: questions.setId,
      instruction: questionVersions.instruction,
      prompt: questionVersions.prompt,
      options: questionVersions.options,
      selectedOptionKey: answers.optionKey,
    })
    .from(attemptQuestions)
    .innerJoin(questionVersions, eq(questionVersions.id, attemptQuestions.questionVersionId))
    .innerJoin(questions, eq(questions.id, questionVersions.questionId))
    .leftJoin(answers, eq(answers.attemptQuestionId, attemptQuestions.id))
    .where(eq(attemptQuestions.attemptId, attemptId))
    .orderBy(asc(attemptQuestions.position))

/** Only for a closed attempt. */
async function loadSolutions(db: Database, attemptId: string) {
  const rows = await db
    .select({
      id: attemptQuestions.id,
      topicId: questionVersions.topicId,
      correctOptionKey: questionVersions.correctOptionKey,
      explanation: questionVersions.explanation,
    })
    .from(attemptQuestions)
    .innerJoin(questionVersions, eq(questionVersions.id, attemptQuestions.questionVersionId))
    .where(eq(attemptQuestions.attemptId, attemptId))
  return new Map(rows.map(({ id, ...solution }) => [id, solution]))
}

/** Questions the student is answering now. An old result must not give their answers away. */
async function openQuestionIds(db: Database, userId: string) {
  const rows = await db
    .select({ id: questionVersions.questionId })
    .from(attempts)
    .innerJoin(attemptQuestions, eq(attemptQuestions.attemptId, attempts.id))
    .innerJoin(questionVersions, eq(questionVersions.id, attemptQuestions.questionVersionId))
    .where(and(eq(attempts.userId, userId), eq(attempts.status, 'in_progress'), not(isOverdue)))
  return new Set(rows.map(({ id }) => id))
}

const loadTopics = (db: Database, attemptId: string) =>
  db
    .select({
      topicId: topics.id,
      title: topics.title,
      score: sql`count(*) filter (
        where ${answers.optionKey} = ${questionVersions.correctOptionKey}
      )`.mapWith(Number),
      maxScore: count(),
    })
    .from(attemptQuestions)
    .innerJoin(questionVersions, eq(questionVersions.id, attemptQuestions.questionVersionId))
    .innerJoin(topics, eq(topics.id, questionVersions.topicId))
    .leftJoin(answers, eq(answers.attemptQuestionId, attemptQuestions.id))
    .where(eq(attemptQuestions.attemptId, attemptId))
    .groupBy(topics.id)
    .orderBy(asc(topics.position), asc(topics.id))

/**
 * The attempt with its questions, which are paid content: the caller has checked access. The queries
 * run one after another on purpose. Each parallel one would open its own connection.
 */
export async function viewAttempt(
  db: Database,
  userId: string,
  { status, closedAt, result, ...shared }: AttemptSummary,
): Promise<Attempt> {
  const asked = await loadQuestions(db, shared.id)
  if (status === 'in_progress') {
    return { ...shared, status, serverTime: new Date().toISOString(), questions: asked }
  }
  if (!closedAt || !result) throw new Error('A closed attempt has no result')
  const solutions = await loadSolutions(db, shared.id)
  const held = await openQuestionIds(db, userId)
  return {
    ...shared,
    status,
    closedAt,
    result,
    topics: await loadTopics(db, shared.id),
    questions: asked.map((question) => {
      // The database keeps every part filled in a published version.
      const { topicId = null, correctOptionKey, explanation } = solutions.get(question.id) ?? {}
      const review = {
        isCorrect: question.selectedOptionKey === correctOptionKey,
        correctOptionKey: correctOptionKey ?? '',
        explanation: explanation ?? '',
      }
      return { ...question, topicId, review: held.has(question.questionId) ? null : review }
    }),
  }
}
