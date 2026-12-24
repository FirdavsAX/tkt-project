import { and, eq, isNull, or, type SQL, sql } from 'drizzle-orm'
import type { Database } from '../../../core/database'
import { schema } from '../../../db'

const { cards, decks, questions } = schema

/** A question shows its published version, and only while it belongs to the deck's module. */
const hasContent = or(
  isNull(cards.questionId),
  and(eq(questions.status, 'published'), eq(questions.moduleId, decks.moduleId)),
)

/** Cards with something to show, whatever the status of their deck. */
export const selectReadyCards = (db: Database, where: SQL | undefined) =>
  db
    .select({ id: cards.id })
    .from(cards)
    .innerJoin(decks, eq(decks.id, cards.deckId))
    .leftJoin(questions, eq(questions.id, cards.questionId))
    .where(and(isNull(cards.archivedAt), hasContent, where))

/**
 * What one student may receive, access aside. A question card carries the correct answer, so it is
 * held back while the student has an open attempt with that question.
 */
export const visibleTo = (userId: string) =>
  and(
    eq(decks.status, 'published'),
    isNull(cards.archivedAt),
    hasContent,
    sql`not exists (
      select 1 from attempts a
      join attempt_questions aq on aq.attempt_id = a.id
      join question_versions qv on qv.id = aq.question_version_id
      where a.user_id = ${userId}
        and a.status = 'in_progress'
        and (a.deadline_at is null or a.deadline_at > now())
        and qv.question_id = ${cards.questionId}
    )`,
  )
