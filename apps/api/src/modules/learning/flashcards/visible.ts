import { and, eq, isNull, or, type SQL } from 'drizzle-orm'
import type { Database } from '../../../core/database'
import { schema } from '../../../db'
import { isNotBeingAnswered } from '../data/open-questions'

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
    isNotBeingAnswered(userId, cards.questionId),
  )
