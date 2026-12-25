import type {
  CardRating,
  CardSchedule,
  Deck,
  DeckList,
  DeckListQuery,
  DueCards,
  DueCardsQuery,
  StudentCard,
} from '@exam-prep/contracts/learning-flashcards'
import { and, asc, count, eq, inArray, lte, type SQL, sql } from 'drizzle-orm'
import type { Database } from '../../../core/database'
import { accessRequired, notFound } from '../../../core/errors'
import { schema } from '../../../db'
import { countReview } from '../achievements'
import { type CardScheduleState, reviewCard } from '../domain/card-schedule'
import { inLesson, lessonIdsOf } from './links'
import { visibleTo } from './visible'

const { cards, cardSchedules, decks, modules, questions, questionVersions } = schema

/** Modules open for the student. */
type OpenModules = ReadonlySet<string>

const viewSchedule = (schedule: CardScheduleState): CardSchedule => ({
  dueAt: schedule.dueAt.toISOString(),
  intervalDays: schedule.intervalDays,
  repetitions: schedule.repetitions,
  lastReviewedAt: schedule.lastReviewedAt.toISOString(),
})

const scheduleOf = (userId: string) =>
  and(eq(cardSchedules.cardId, cards.id), eq(cardSchedules.userId, userId))

/** The only place that builds the cards a student receives. */
function selectCards(db: Database, userId: string, where: SQL | undefined) {
  return db
    .select({ card: cards, version: questionVersions, schedule: cardSchedules })
    .from(cards)
    .innerJoin(decks, eq(decks.id, cards.deckId))
    .leftJoin(questions, eq(questions.id, cards.questionId))
    .leftJoin(questionVersions, eq(questionVersions.id, questions.publishedVersionId))
    .leftJoin(cardSchedules, scheduleOf(userId))
    .where(and(visibleTo(userId), where))
    .$dynamic()
}

function viewCard({
  card,
  version,
  schedule,
}: Awaited<ReturnType<typeof selectCards>>[number]): StudentCard {
  return {
    id: card.id,
    deckId: card.deckId,
    content: version
      ? {
          type: 'question',
          questionId: version.questionId,
          instruction: version.instruction,
          prompt: version.prompt,
          options: version.options,
          // The database keeps both filled in a published version.
          correctOptionKey: version.correctOptionKey ?? '',
          explanation: version.explanation ?? '',
        }
      : { type: 'text', front: card.front ?? '', back: card.back ?? '' },
    schedule: schedule && viewSchedule(schedule),
  }
}

export async function listDecks(
  db: Database,
  userId: string,
  open: OpenModules,
  { moduleId, topicId, lessonId }: DeckListQuery,
): Promise<DeckList> {
  if ((await db.$count(modules, eq(modules.id, moduleId))) === 0) throw notFound()
  const rows = await db
    .select({ deck: decks, lessonIds: lessonIdsOf })
    .from(decks)
    .where(
      and(
        eq(decks.moduleId, moduleId),
        eq(decks.status, 'published'),
        topicId ? eq(decks.topicId, topicId) : undefined,
        lessonId ? inLesson(db, lessonId) : undefined,
      ),
    )
    .orderBy(asc(decks.createdAt), asc(decks.id))
  const counts = await db
    .select({
      deckId: cards.deckId,
      cardCount: count(),
      newCount: sql`count(*) filter (where ${cardSchedules.cardId} is null)`.mapWith(Number),
      dueCount: sql`count(*) filter (where ${cardSchedules.dueAt} <= now())`.mapWith(Number),
    })
    .from(cards)
    .innerJoin(decks, eq(decks.id, cards.deckId))
    .leftJoin(questions, eq(questions.id, cards.questionId))
    .leftJoin(cardSchedules, scheduleOf(userId))
    .where(and(visibleTo(userId), eq(decks.moduleId, moduleId)))
    .groupBy(cards.deckId)
  const countsOf = new Map(counts.map(({ deckId, ...numbers }) => [deckId, numbers]))
  return {
    hasAccess: open.has(moduleId),
    decks: rows.map(({ deck, lessonIds }) => ({
      ...viewDeck(deck, lessonIds),
      ...(countsOf.get(deck.id) ?? { cardCount: 0, newCount: 0, dueCount: 0 }),
    })),
  }
}

const viewDeck = (
  { id, moduleId, topicId, title, description }: typeof decks.$inferSelect,
  lessonIds: string[],
) => ({ id, moduleId, topicId, lessonIds, title, description })

export async function readDeck(
  db: Database,
  userId: string,
  open: OpenModules,
  deckId: string,
): Promise<Deck> {
  const [found] = await db
    .select({ deck: decks, lessonIds: lessonIdsOf })
    .from(decks)
    .where(and(eq(decks.id, deckId), eq(decks.status, 'published')))
  if (!found) throw notFound()
  if (!open.has(found.deck.moduleId)) throw accessRequired()
  const rows = await selectCards(db, userId, eq(cards.deckId, deckId)).orderBy(
    asc(cards.position),
    asc(cards.id),
  )
  return { ...viewDeck(found.deck, found.lessonIds), cards: rows.map(viewCard) }
}

/** Reviewed cards whose time has come, from open modules only. */
export async function listDueCards(
  db: Database,
  userId: string,
  open: OpenModules,
  { moduleId, deckId, limit }: DueCardsQuery,
): Promise<DueCards> {
  const isDue = and(
    inArray(decks.moduleId, [...open]),
    lte(cardSchedules.dueAt, sql`now()`),
    moduleId ? eq(decks.moduleId, moduleId) : undefined,
    deckId ? eq(cards.deckId, deckId) : undefined,
  )
  const total = await db.$count(selectCards(db, userId, isDue).as('due'))
  const rows = await selectCards(db, userId, isDue)
    .orderBy(asc(cardSchedules.dueAt), asc(cards.id))
    .limit(limit)
  return { total, cards: rows.map(viewCard) }
}

export async function saveReview(
  tx: Database,
  userId: string,
  open: OpenModules,
  cardId: string,
  rating: CardRating,
): Promise<CardSchedule> {
  const [card] = await tx
    .select({ moduleId: decks.moduleId })
    .from(cards)
    .innerJoin(decks, eq(decks.id, cards.deckId))
    .leftJoin(questions, eq(questions.id, cards.questionId))
    .where(and(eq(cards.id, cardId), visibleTo(userId)))
  if (!card) throw notFound()
  if (!open.has(card.moduleId)) throw accessRequired()

  const [current] = await tx
    .select()
    .from(cardSchedules)
    .where(and(eq(cardSchedules.userId, userId), eq(cardSchedules.cardId, cardId)))
    .for('update')
  const now = new Date()
  await countReview(tx, userId, { lastReviewedAt: current?.lastReviewedAt ?? null, now })
  const next = reviewCard(current ?? null, rating, now)
  // Two first reviews at once both count as the first, so the later one simply wins.
  await tx
    .insert(cardSchedules)
    .values({ userId, cardId, ...next })
    .onConflictDoUpdate({ target: [cardSchedules.userId, cardSchedules.cardId], set: next })
  return viewSchedule(next)
}
