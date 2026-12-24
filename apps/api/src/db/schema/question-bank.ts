import { sql } from 'drizzle-orm'
import {
  type AnyPgColumn,
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { modules, topics } from './catalog'
import { contentStatus, createdAt, id, instant, position, updatedAt } from './columns'
import { userRef } from './identity'

export const questionType = pgEnum('question_type', ['multiple_choice', 'matching'])
export const difficulty = pgEnum('difficulty', ['easy', 'medium', 'hard'])

export type QuestionOption = { key: string; text: string }

export const sources = pgTable(
  'sources',
  {
    id: id(),
    title: text(),
    author: text(),
    url: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [check('sources_named_check', sql`num_nonnulls(${t.title}, ${t.author}) > 0`)],
)

export const collections = pgTable('collections', {
  id: id(),
  moduleId: uuid().references(() => modules.id),
  name: text().notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
})

export const tags = pgTable('tags', {
  id: id(),
  name: text().notNull().unique(),
  createdAt: createdAt(),
})

/** Written when the methodist confirms the preview. Only valid rows become draft questions. */
export const importBatches = pgTable(
  'import_batches',
  {
    id: id(),
    fileName: text().notNull(),
    totalRows: integer().notNull(),
    savedRows: integer().notNull(),
    createdBy: userRef().notNull(),
    createdAt: createdAt(),
  },
  (t) => [check('import_batches_rows_check', sql`${t.savedRows} between 0 and ${t.totalRows}`)],
)

/**
 * Current instruction and options shared by a group of matching questions. Every question version
 * keeps its own copy, so changing the set means a new version of each of its questions.
 */
export const questionSets = pgTable('question_sets', {
  id: id(),
  moduleId: uuid()
    .notNull()
    .references(() => modules.id),
  instruction: text().notNull(),
  options: jsonb().$type<QuestionOption[]>().notNull(),
  createdBy: userRef(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
})

export const questions = pgTable(
  'questions',
  {
    id: id(),
    type: questionType().notNull(),
    moduleId: uuid()
      .notNull()
      .references(() => modules.id),
    collectionId: uuid().references(() => collections.id),
    setId: uuid().references(() => questionSets.id),
    setPosition: position(),
    status: contentStatus().notNull().default('draft'),
    publishedVersionId: uuid(),
    importBatchId: uuid().references(() => importBatches.id),
    createdBy: userRef(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index().on(t.moduleId, t.status),
    index().on(t.collectionId),
    index().on(t.setId),
    index().on(t.importBatchId),
    foreignKey({
      name: 'questions_published_version_fk',
      columns: [t.publishedVersionId, t.id],
      foreignColumns: [questionVersions.id, questionVersions.questionId],
    }),
    check(
      'questions_published_check',
      sql`${t.status} <> 'published' or ${t.publishedVersionId} is not null`,
    ),
    check('questions_set_check', sql`(${t.type} = 'matching') = (${t.setId} is not null)`),
  ],
)

/** A version without `publishedAt` is the draft and may be incomplete. */
export const questionVersions = pgTable(
  'question_versions',
  {
    id: id(),
    questionId: uuid()
      .notNull()
      .references((): AnyPgColumn => questions.id),
    versionNumber: integer().notNull(),
    topicId: uuid().references(() => topics.id),
    difficulty: difficulty(),
    /** Copied from the set for matching questions. */
    instruction: text(),
    prompt: text().notNull(),
    options: jsonb().$type<QuestionOption[]>().notNull(),
    correctOptionKey: text(),
    explanation: text(),
    isOriginal: boolean().notNull().default(false),
    sourceId: uuid().references(() => sources.id),
    /** Hash of the normalised prompt and options. A match is a warning, not an error. */
    contentHash: text().notNull(),
    createdBy: userRef(),
    publishedBy: userRef(),
    publishedAt: instant(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique().on(t.questionId, t.versionNumber),
    unique().on(t.id, t.questionId),
    uniqueIndex('question_versions_one_draft')
      .on(t.questionId)
      .where(sql`${t.publishedAt} is null`),
    index().on(t.topicId, t.difficulty),
    index().on(t.contentHash),
    check(
      'question_versions_complete_check',
      sql`${t.publishedAt} is null or num_nulls(${t.topicId}, ${t.difficulty}, ${t.correctOptionKey}, ${t.explanation}) = 0`,
    ),
    check(
      'question_versions_source_check',
      sql`${t.publishedAt} is null or ${t.isOriginal} or ${t.sourceId} is not null`,
    ),
  ],
)

export const questionTags = pgTable(
  'question_tags',
  {
    questionId: uuid()
      .notNull()
      .references(() => questions.id, { onDelete: 'cascade' }),
    tagId: uuid()
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.questionId, t.tagId] }), index().on(t.tagId)],
)
