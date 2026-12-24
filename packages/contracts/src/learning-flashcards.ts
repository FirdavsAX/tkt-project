import { z } from 'zod'
import { questionOptionSchema } from './question-bank'

/** Codes flashcards add to the common ones. */
export const flashcardErrorCodes = [
  'module_not_found',
  'topic_not_in_module',
  'lesson_not_in_module',
  'question_not_in_module',
  'question_already_in_deck',
  /** The deck has as many cards as it can hold. */
  'deck_full',
  /** Students would see no cards: there are none, or their questions are not published. */
  'deck_empty',
  /** The new order must name every card of the deck once. */
  'order_outdated',
] as const

export type FlashcardErrorCode = (typeof flashcardErrorCodes)[number]

// PostgreSQL returns lower case, so IDs are compared in lower case too.
const id = z.uuid().toLowerCase()
const unique = (values: string[]) => new Set(values).size === values.length

export const maxDeckCards = 500

export const deckParamsSchema = z.object({ deckId: id })
export const cardParamsSchema = z.object({ cardId: id })

export const deckStatusSchema = z.enum(['draft', 'published', 'archived'])

// Studio

export const deckInputSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().min(1).max(5000).nullable(),
  topicId: id.nullable(),
  lessonIds: z.array(id).max(100).refine(unique, 'IDs must not repeat'),
})
export type DeckInput = z.infer<typeof deckInputSchema>

/** A deck stays in its module, because the module decides who may open it. */
export const createDeckSchema = deckInputSchema.extend({ moduleId: id })
export type CreateDeck = z.infer<typeof createDeckSchema>

const side = z.string().trim().min(1).max(5000)

/** A card has its own two sides or shows a question from the bank. */
export const cardInputSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('text'), front: side, back: side }),
  z.object({ type: z.literal('question'), questionId: id }),
])
export type CardInput = z.infer<typeof cardInputSchema>

export const cardOrderSchema = z.object({
  ids: z.array(id).min(1).max(maxDeckCards).refine(unique, 'IDs must not repeat'),
})

export const studioDeckListQuerySchema = z.object({
  moduleId: id,
  topicId: id.optional(),
  lessonId: id.optional(),
  status: deckStatusSchema.optional(),
})
export type StudioDeckListQuery = z.infer<typeof studioDeckListQuerySchema>

const studioDeckShape = z.object({
  id: z.uuid(),
  moduleId: z.uuid(),
  topicId: z.uuid().nullable(),
  lessonIds: z.array(z.uuid()),
  status: deckStatusSchema,
  title: z.string(),
  description: z.string().nullable(),
  updatedAt: z.iso.datetime(),
})

export const studioDeckListSchema = z.object({
  decks: z.array(studioDeckShape.extend({ cardCount: z.int() })),
})
export type StudioDeckList = z.infer<typeof studioDeckListSchema>

export const studioDeckSchema = studioDeckShape.extend({
  /** In order. */
  cards: z.array(
    z.object({
      id: z.uuid(),
      content: z.discriminatedUnion('type', [
        z.object({ type: z.literal('text'), front: z.string(), back: z.string() }),
        z.object({
          type: z.literal('question'),
          questionId: z.uuid(),
          /** Students see the card only while the question is published. */
          status: deckStatusSchema,
          /** The published text, or the newest while nothing is published. */
          prompt: z.string(),
        }),
      ]),
    }),
  ),
})
export type StudioDeck = z.infer<typeof studioDeckSchema>

// Students

export const cardRatingSchema = z.enum(['again', 'hard', 'good', 'easy'])
export type CardRating = z.infer<typeof cardRatingSchema>

export const cardScheduleSchema = z.object({
  dueAt: z.iso.datetime(),
  /** Zero while the student is still learning the card. */
  intervalDays: z.int(),
  /** Successful repetitions in a row. */
  repetitions: z.int(),
  lastReviewedAt: z.iso.datetime(),
})
export type CardSchedule = z.infer<typeof cardScheduleSchema>

export const studentCardSchema = z.object({
  id: z.uuid(),
  deckId: z.uuid(),
  content: z.discriminatedUnion('type', [
    z.object({ type: z.literal('text'), front: z.string(), back: z.string() }),
    z.object({
      type: z.literal('question'),
      questionId: z.uuid(),
      instruction: z.string().nullable(),
      prompt: z.string(),
      options: z.array(questionOptionSchema),
      correctOptionKey: z.string(),
      explanation: z.string(),
    }),
  ]),
  /** Null until the first review. */
  schedule: cardScheduleSchema.nullable(),
})
export type StudentCard = z.infer<typeof studentCardSchema>

export const deckListQuerySchema = z.object({
  moduleId: id,
  topicId: id.optional(),
  lessonId: id.optional(),
})
export type DeckListQuery = z.infer<typeof deckListQuerySchema>

const deckShape = z.object({
  id: z.uuid(),
  moduleId: z.uuid(),
  topicId: z.uuid().nullable(),
  lessonIds: z.array(z.uuid()),
  title: z.string(),
  description: z.string().nullable(),
})

/** Titles and counts are visible without access, the cards are not. */
export const deckListSchema = z.object({
  hasAccess: z.boolean(),
  decks: z.array(
    deckShape.extend({
      cardCount: z.int(),
      /** Never reviewed. */
      newCount: z.int(),
      /** Reviewed before and ready to repeat now. */
      dueCount: z.int(),
    }),
  ),
})
export type DeckList = z.infer<typeof deckListSchema>

export const deckSchema = deckShape.extend({ cards: z.array(studentCardSchema) })
export type Deck = z.infer<typeof deckSchema>

export const dueCardsQuerySchema = z.object({
  moduleId: id.optional(),
  deckId: id.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
})
export type DueCardsQuery = z.infer<typeof dueCardsQuerySchema>

export const dueCardsSchema = z.object({
  /** All due cards, also those beyond `limit`. */
  total: z.int(),
  /** The longest waiting first. */
  cards: z.array(studentCardSchema),
})
export type DueCards = z.infer<typeof dueCardsSchema>

export const reviewCardSchema = z.object({ rating: cardRatingSchema })
