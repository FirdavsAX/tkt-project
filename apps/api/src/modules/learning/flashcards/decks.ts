import {
  type CardInput,
  type CreateDeck,
  type DeckInput,
  maxDeckCards,
  type StudioDeck,
  type StudioDeckList,
  type StudioDeckListQuery,
} from '@exam-prep/contracts/learning-flashcards'
import { and, asc, count, desc, eq, inArray, isNull, max, ne, sql } from 'drizzle-orm'
import type { Database } from '../../../core/database'
import { notFound } from '../../../core/errors'
import { schema } from '../../../db'
import { writeAudit } from '../../operations/audit'
import { flashcardError } from './errors'
import { inLesson, lessonIdsOf } from './links'
import { selectReadyCards } from './visible'

const { cards, deckLessons, decks, lessons, modules, questions, questionVersions, topics } = schema

type DeckRow = typeof decks.$inferSelect

const activeCards = (deckId: string) => and(eq(cards.deckId, deckId), isNull(cards.archivedAt))

const viewDeck = (
  { createdBy: _, createdAt: __, updatedAt, ...deck }: DeckRow,
  lessonIds: string[],
) => ({ ...deck, lessonIds, updatedAt: updatedAt.toISOString() })

export async function listStudioDecks(
  db: Database,
  { moduleId, topicId, lessonId, status }: StudioDeckListQuery,
): Promise<StudioDeckList['decks']> {
  const rows = await db
    .select({ deck: decks, lessonIds: lessonIdsOf, cardCount: count(cards.id) })
    .from(decks)
    .leftJoin(cards, and(eq(cards.deckId, decks.id), isNull(cards.archivedAt)))
    .where(
      and(
        eq(decks.moduleId, moduleId),
        topicId ? eq(decks.topicId, topicId) : undefined,
        lessonId ? inLesson(db, lessonId) : undefined,
        status && eq(decks.status, status),
      ),
    )
    .groupBy(decks.id)
    .orderBy(desc(decks.updatedAt), asc(decks.id))
  return rows.map(({ deck, lessonIds, cardCount }) => ({ ...viewDeck(deck, lessonIds), cardCount }))
}

export async function readStudioDeck(db: Database, deckId: string): Promise<StudioDeck> {
  const [found] = await db
    .select({ deck: decks, lessonIds: lessonIdsOf })
    .from(decks)
    .where(eq(decks.id, deckId))
  if (!found) throw notFound()
  const rows = await db
    .select({ card: cards, status: questions.status, prompt: questionVersions.prompt })
    .from(cards)
    .leftJoin(questions, eq(questions.id, cards.questionId))
    .leftJoin(
      questionVersions,
      eq(
        questionVersions.id,
        sql`coalesce(${questions.publishedVersionId}, (
          select v.id from question_versions v where v.question_id = ${questions.id}
          order by v.version_number desc limit 1
        ))`,
      ),
    )
    .where(activeCards(deckId))
    .orderBy(asc(cards.position), asc(cards.id))
  return {
    ...viewDeck(found.deck, found.lessonIds),
    cards: rows.map(({ card: { id, questionId, front, back }, status, prompt }) => ({
      id,
      content:
        questionId && status
          ? { type: 'question', questionId, status, prompt: prompt ?? '' }
          : { type: 'text', front: front ?? '', back: back ?? '' },
    })),
  }
}

/** Changes to one deck and its cards wait for each other. */
async function lockDeck(tx: Database, deckId: string) {
  const [deck] = await tx.select().from(decks).where(eq(decks.id, deckId)).for('update')
  if (!deck) throw notFound()
  return deck
}

/** Shows the deck as changed when only its cards or lessons were. */
const touchDeck = (tx: Database, deckId: string) =>
  tx.update(decks).set({ updatedAt: new Date() }).where(eq(decks.id, deckId))

async function requireTopic(tx: Database, moduleId: string, topicId: string | null) {
  if (topicId === null) return
  const isHere = and(eq(topics.id, topicId), eq(topics.moduleId, moduleId))
  if ((await tx.$count(topics, isHere)) === 0) {
    throw flashcardError(422, 'topic_not_in_module', 'The module has no such topic')
  }
}

async function saveLessons(tx: Database, deckId: string, moduleId: string, lessonIds: string[]) {
  const areHere = and(inArray(lessons.id, lessonIds), eq(lessons.moduleId, moduleId))
  if ((await tx.$count(lessons, areHere)) < lessonIds.length) {
    throw flashcardError(422, 'lesson_not_in_module', 'The module has no such lesson')
  }
  await tx.delete(deckLessons).where(eq(deckLessons.deckId, deckId))
  if (lessonIds.length > 0) {
    await tx.insert(deckLessons).values(lessonIds.map((lessonId) => ({ deckId, lessonId })))
  }
}

export async function createDeck(
  tx: Database,
  { moduleId, lessonIds, ...details }: CreateDeck,
  userId: string,
) {
  if ((await tx.$count(modules, eq(modules.id, moduleId))) === 0) {
    throw flashcardError(422, 'module_not_found', 'The module does not exist')
  }
  await requireTopic(tx, moduleId, details.topicId)
  const [deck] = await tx
    .insert(decks)
    .values({ ...details, moduleId, createdBy: userId })
    .returning({ id: decks.id })
  if (!deck) throw new Error('The deck was not saved')
  await saveLessons(tx, deck.id, moduleId, lessonIds)
  return deck
}

export async function updateDeck(
  db: Database,
  deckId: string,
  { lessonIds, ...details }: DeckInput,
) {
  await db.transaction(async (tx) => {
    const { moduleId } = await lockDeck(tx, deckId)
    await requireTopic(tx, moduleId, details.topicId)
    await tx.update(decks).set(details).where(eq(decks.id, deckId))
    await saveLessons(tx, deckId, moduleId, lessonIds)
  })
}

/** Also brings back an archived deck. Repeating it changes nothing. */
export async function publishDeck(db: Database, deckId: string, userId: string) {
  await db.transaction(async (tx) => {
    const deck = await lockDeck(tx, deckId)
    if (deck.status === 'published') return
    const ready = await selectReadyCards(tx, eq(cards.deckId, deckId)).limit(1)
    if (ready.length === 0) {
      throw flashcardError(409, 'deck_empty', 'The deck has no card a student could see')
    }
    await setStatus(tx, deckId, 'published', userId)
  })
}

/** Repeating it changes nothing. The cards and every student's schedule stay. */
export async function archiveDeck(db: Database, deckId: string, userId: string) {
  await db.transaction(async (tx) => {
    const deck = await lockDeck(tx, deckId)
    if (deck.status !== 'archived') await setStatus(tx, deckId, 'archived', userId)
  })
}

async function setStatus(
  tx: Database,
  deckId: string,
  status: 'published' | 'archived',
  userId: string,
) {
  await tx.update(decks).set({ status }).where(eq(decks.id, deckId))
  await writeAudit(tx, {
    actorId: userId,
    action: `deck.${status}`,
    entityType: 'deck',
    entityId: deckId,
    reason: null,
  })
}

// Cards

async function contentValues(tx: Database, deck: DeckRow, input: CardInput, cardId?: string) {
  if (input.type === 'text') return { front: input.front, back: input.back, questionId: null }
  const { questionId } = input
  // Locked, so the question is not deleted before the card points to it.
  const found = await tx
    .select({ id: questions.id })
    .from(questions)
    .where(and(eq(questions.id, questionId), eq(questions.moduleId, deck.moduleId)))
    .for('share')
  if (found.length === 0) {
    throw flashcardError(422, 'question_not_in_module', 'The module has no such question')
  }
  const isRepeated = and(
    activeCards(deck.id),
    eq(cards.questionId, questionId),
    cardId ? ne(cards.id, cardId) : undefined,
  )
  if ((await tx.$count(cards, isRepeated)) > 0) {
    throw flashcardError(409, 'question_already_in_deck', 'The deck already has this question')
  }
  return { front: null, back: null, questionId }
}

export async function addCard(tx: Database, deckId: string, input: CardInput) {
  const deck = await lockDeck(tx, deckId)
  const [used] = await tx
    .select({ total: count(), last: max(cards.position) })
    .from(cards)
    .where(activeCards(deckId))
  if (used && used.total >= maxDeckCards) {
    throw flashcardError(409, 'deck_full', 'The deck cannot hold more cards')
  }
  const [card] = await tx
    .insert(cards)
    .values({
      ...(await contentValues(tx, deck, input)),
      deckId,
      position: (used?.last ?? -1) + 1,
    })
    .returning({ id: cards.id })
  if (!card) throw new Error('The card was not saved')
  await touchDeck(tx, deckId)
  return card
}

/** Locks the deck of a card that is still in it. */
async function lockDeckOfCard(tx: Database, cardId: string) {
  const isActive = and(eq(cards.id, cardId), isNull(cards.archivedAt))
  const [card] = await tx.select({ deckId: cards.deckId }).from(cards).where(isActive)
  if (!card) throw notFound()
  const deck = await lockDeck(tx, card.deckId)
  // Someone may have removed the card while this change waited.
  if ((await tx.$count(cards, isActive)) === 0) throw notFound()
  return deck
}

/** Students keep their schedule for the card. */
export async function updateCard(db: Database, cardId: string, input: CardInput) {
  await db.transaction(async (tx) => {
    const deck = await lockDeckOfCard(tx, cardId)
    const values = await contentValues(tx, deck, input, cardId)
    await tx.update(cards).set(values).where(eq(cards.id, cardId))
    await touchDeck(tx, deck.id)
  })
}

/** Takes the card out of the deck. The row stays, because schedules point to it. */
export async function archiveCard(db: Database, cardId: string) {
  await db.transaction(async (tx) => {
    const deck = await lockDeckOfCard(tx, cardId)
    await tx.update(cards).set({ archivedAt: new Date() }).where(eq(cards.id, cardId))
    await touchDeck(tx, deck.id)
  })
}

export async function orderCards(db: Database, deckId: string, ids: string[]) {
  await db.transaction(async (tx) => {
    await lockDeck(tx, deckId)
    const current = await tx.select({ id: cards.id }).from(cards).where(activeCards(deckId))
    const named = new Set(ids)
    if (current.length !== ids.length || current.some(({ id }) => !named.has(id))) {
      throw flashcardError(409, 'order_outdated', 'The list has changed')
    }
    const list = sql.join(
      ids.map((id) => sql`${id}`),
      sql`, `,
    )
    await tx
      .update(cards)
      .set({ position: sql`array_position(array[${list}]::uuid[], ${cards.id}) - 1` })
      .where(activeCards(deckId))
    await touchDeck(tx, deckId)
  })
}
