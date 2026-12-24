import { eq, inArray, sql } from 'drizzle-orm'
import type { Database } from '../../../core/database'
import { schema } from '../../../db'

const { deckLessons, decks } = schema

/** The lessons of a deck as one column, in their order in the module. */
export const lessonIdsOf = sql<string[]>`(
  select coalesce(json_agg(dl.lesson_id order by l.position, l.id), '[]')
  from deck_lessons dl join lessons l on l.id = dl.lesson_id
  where dl.deck_id = ${decks}.id
)`

export const inLesson = (db: Database, lessonId: string) =>
  inArray(
    decks.id,
    db
      .select({ id: deckLessons.deckId })
      .from(deckLessons)
      .where(eq(deckLessons.lessonId, lessonId)),
  )
