import { type AnyColumn, type SQL, sql } from 'drizzle-orm'

/**
 * True unless the student has an open attempt with the question. Whatever shows a correct answer
 * outside its own attempt must check it.
 */
export const isNotBeingAnswered = (userId: string, questionId: AnyColumn | SQL.Aliased) =>
  sql`not exists (
    select 1 from attempts a
    join attempt_questions aq on aq.attempt_id = a.id
    join question_versions qv on qv.id = aq.question_version_id
    where a.user_id = ${userId}
      and a.status = 'in_progress'
      and (a.deadline_at is null or a.deadline_at > now())
      and qv.question_id = ${questionId}
  )`
