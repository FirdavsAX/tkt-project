import type { QuestionResults, QuestionResultsQuery } from '@exam-prep/contracts/analytics'
import { and, asc, count, desc, eq, sql } from 'drizzle-orm'
import type { Database } from '../../../core/database'
import { schema } from '../../../db'
import { periodsOf } from '../domain/analytics'
import { during, isStudent } from './shared'

const { answers, attemptQuestions, attempts, modules, questions, questionVersions } = schema

export async function listQuestionResults(
  db: Database,
  { days, moduleId, sort, direction, limit, offset }: QuestionResultsQuery,
  now: Date,
): Promise<QuestionResults> {
  const { current } = periodsOf(Number(days), now)
  const correct = sql`count(*) filter (
    where ${answers.optionKey} = ${questionVersions.correctOptionKey}
  )`
  const skipped = sql`count(*) filter (where ${answers.optionKey} is null)`
  const select = () =>
    db
      .select({
        questionId: questions.id,
        prompt: questionVersions.prompt,
        moduleTitle: modules.title,
        asked: count().as('asked'),
        correctPercent: sql`${correct} * 100 / count(*)`.mapWith(Number).as('correct_percent'),
        skippedPercent: sql`${skipped} * 100 / count(*)`.mapWith(Number).as('skipped_percent'),
      })
      .from(attempts)
      .innerJoin(attemptQuestions, eq(attemptQuestions.attemptId, attempts.id))
      .innerJoin(questionVersions, eq(questionVersions.id, attemptQuestions.questionVersionId))
      .innerJoin(questions, eq(questions.publishedVersionId, questionVersions.id))
      .innerJoin(modules, eq(modules.id, questions.moduleId))
      .leftJoin(answers, eq(answers.attemptQuestionId, attemptQuestions.id))
      .where(
        and(
          during(attempts.closedAt, current),
          isStudent(db, attempts.userId),
          moduleId ? eq(questions.moduleId, moduleId) : undefined,
        ),
      )
      .groupBy(questions.id, questionVersions.id, modules.id)
      .$dynamic()
  const value = {
    correct: sql`${correct}::numeric / count(*)`,
    skipped: sql`${skipped}::numeric / count(*)`,
    asked: count(),
  }[sort]
  const [total, rows] = await Promise.all([
    db.$count(select().as('question_results')),
    select()
      // Of two equal questions, the one more students saw matters more.
      .orderBy((direction === 'asc' ? asc : desc)(value), desc(count()), asc(questions.id))
      .limit(limit)
      .offset(offset),
  ])
  return { total, questions: rows }
}
