import { sql } from 'drizzle-orm'
import {
  check,
  date,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  uuid,
} from 'drizzle-orm/pg-core'
import { attemptQuestions } from './assessment'
import { lessons, lessonVersions, modules, topics } from './catalog'
import { contentStatus, createdAt, id, instant, position, updatedAt } from './columns'
import { userRef } from './identity'
import { questions } from './question-bank'

export const lessonProgress = pgTable(
  'lesson_progress',
  {
    userId: userRef().notNull(),
    lessonId: uuid().notNull(),
    /** The version the student last opened. */
    lessonVersionId: uuid().notNull(),
    startedAt: instant().notNull().defaultNow(),
    completedAt: instant(),
    masteredAt: instant(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.lessonId] }),
    index().on(t.lessonId),
    foreignKey({
      name: 'lesson_progress_version_fk',
      columns: [t.lessonVersionId, t.lessonId],
      foreignColumns: [lessonVersions.id, lessonVersions.lessonId],
    }),
  ],
)

export const videoPositions = pgTable(
  'video_positions',
  {
    userId: userRef().notNull(),
    lessonId: uuid()
      .notNull()
      .references(() => lessons.id),
    /** A position is only valid for the video it was saved on. */
    videoKey: text().notNull(),
    seconds: integer().notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.lessonId] }),
    check('video_positions_seconds_check', sql`${t.seconds} >= 0`),
  ],
)

/** One row per question a student got wrong, kept up to date across attempts. */
export const mistakes = pgTable(
  'mistakes',
  {
    userId: userRef().notNull(),
    questionId: uuid()
      .notNull()
      .references(() => questions.id),
    lastAttemptQuestionId: uuid()
      .notNull()
      .references(() => attemptQuestions.id),
    wrongCount: integer().notNull().default(1),
    lastWrongAt: instant().notNull().defaultNow(),
    resolvedAt: instant(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.questionId] }),
    check('mistakes_count_check', sql`${t.wrongCount} > 0`),
  ],
)

export const decks = pgTable(
  'decks',
  {
    id: id(),
    moduleId: uuid()
      .notNull()
      .references(() => modules.id),
    topicId: uuid().references(() => topics.id),
    status: contentStatus().notNull().default('draft'),
    title: text().notNull(),
    description: text(),
    createdBy: userRef(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index().on(t.moduleId, t.status)],
)

export const deckLessons = pgTable(
  'deck_lessons',
  {
    deckId: uuid()
      .notNull()
      .references(() => decks.id, { onDelete: 'cascade' }),
    lessonId: uuid()
      .notNull()
      .references(() => lessons.id),
  },
  (t) => [primaryKey({ columns: [t.deckId, t.lessonId] }), index().on(t.lessonId)],
)

/** A card has its own two sides or shows a question from the bank. */
export const cards = pgTable(
  'cards',
  {
    id: id(),
    deckId: uuid()
      .notNull()
      .references(() => decks.id),
    questionId: uuid().references(() => questions.id),
    front: text(),
    back: text(),
    position: position(),
    archivedAt: instant(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index().on(t.deckId, t.position),
    index().on(t.questionId),
    check(
      'cards_content_check',
      sql`${t.questionId} is not null or num_nulls(${t.front}, ${t.back}) = 0`,
    ),
  ],
)

export const cardSchedules = pgTable(
  'card_schedules',
  {
    userId: userRef().notNull(),
    cardId: uuid()
      .notNull()
      .references(() => cards.id),
    /** SM-2 ease factor in thousandths, so the arithmetic stays exact. */
    easeMilli: integer().notNull(),
    intervalDays: integer().notNull(),
    repetitions: integer().notNull(),
    dueAt: instant().notNull(),
    lastReviewedAt: instant().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.cardId] }),
    index().on(t.userId, t.dueAt),
    check(
      'card_schedules_values_check',
      sql`${t.easeMilli} > 0 and ${t.intervalDays} >= 0 and ${t.repetitions} >= 0`,
    ),
  ],
)

/** Learning activity per local calendar day. `qualifiedAt` is set once the day counts. */
export const streakDays = pgTable(
  'streak_days',
  {
    userId: userRef().notNull(),
    day: date({ mode: 'string' }).notNull(),
    cardsReviewed: integer().notNull().default(0),
    qualifiedAt: instant(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day] })],
)

export const badges = pgTable(
  'badges',
  {
    userId: userRef().notNull(),
    code: text().notNull(),
    earnedAt: instant().notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.code] })],
)
