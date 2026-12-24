import { sql } from 'drizzle-orm'
import {
  type AnyPgColumn,
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { lessons, modules, topics } from './catalog'
import { contentStatus, createdAt, id, instant, updatedAt } from './columns'
import { userRef } from './identity'
import { difficulty, questions, questionVersions } from './question-bank'

export const assessmentKind = pgEnum('assessment_kind', ['practice', 'mock'])
export const attemptStatus = pgEnum('attempt_status', ['in_progress', 'submitted', 'expired'])

export const assessments = pgTable(
  'assessments',
  {
    id: id(),
    kind: assessmentKind().notNull(),
    moduleId: uuid()
      .notNull()
      .references(() => modules.id),
    lessonId: uuid().references(() => lessons.id),
    status: contentStatus().notNull().default('draft'),
    publishedVersionId: uuid(),
    createdBy: userRef(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique().on(t.id, t.kind),
    index().on(t.moduleId, t.status),
    index().on(t.lessonId),
    foreignKey({
      name: 'assessments_published_version_fk',
      columns: [t.publishedVersionId, t.id],
      foreignColumns: [assessmentVersions.id, assessmentVersions.assessmentId],
    }),
    check(
      'assessments_published_check',
      sql`${t.status} <> 'published' or ${t.publishedVersionId} is not null`,
    ),
  ],
)

/** A version without `publishedAt` is the draft. A published version never changes. */
export const assessmentVersions = pgTable(
  'assessment_versions',
  {
    id: id(),
    assessmentId: uuid()
      .notNull()
      .references((): AnyPgColumn => assessments.id),
    versionNumber: integer().notNull(),
    title: text().notNull(),
    description: text(),
    questionCount: integer().notNull(),
    timeLimitMinutes: integer(),
    /** The target is either a number of points or a percentage, never both. */
    passScore: integer(),
    passPercent: integer(),
    /** At most `attemptLimit` attempts per `attemptWindowHours`. Both empty means no limit. */
    attemptLimit: integer(),
    attemptWindowHours: integer(),
    createdBy: userRef(),
    publishedBy: userRef(),
    publishedAt: instant(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique().on(t.assessmentId, t.versionNumber),
    unique().on(t.id, t.assessmentId),
    uniqueIndex('assessment_versions_one_draft')
      .on(t.assessmentId)
      .where(sql`${t.publishedAt} is null`),
    check('assessment_versions_count_check', sql`${t.questionCount} > 0`),
    check('assessment_versions_time_check', sql`${t.timeLimitMinutes} > 0`),
    check(
      'assessment_versions_target_check',
      sql`num_nonnulls(${t.passScore}, ${t.passPercent}) <= 1 and ${t.passScore} between 1 and ${t.questionCount} and ${t.passPercent} between 1 and 100`,
    ),
    check(
      'assessment_versions_limit_check',
      sql`(${t.attemptLimit} is null) = (${t.attemptWindowHours} is null) and ${t.attemptLimit} > 0 and ${t.attemptWindowHours} > 0`,
    ),
  ],
)

/** The questions of a practice test, or the pool a mock draws from, in the methodist's order. */
export const assessmentVersionQuestions = pgTable(
  'assessment_version_questions',
  {
    assessmentVersionId: uuid()
      .notNull()
      .references(() => assessmentVersions.id, { onDelete: 'cascade' }),
    questionId: uuid()
      .notNull()
      .references(() => questions.id),
    position: integer().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.assessmentVersionId, t.questionId] }),
    unique().on(t.assessmentVersionId, t.position),
    index().on(t.questionId),
  ],
)

export const blueprintRules = pgTable(
  'blueprint_rules',
  {
    id: id(),
    assessmentVersionId: uuid()
      .notNull()
      .references(() => assessmentVersions.id, { onDelete: 'cascade' }),
    topicId: uuid()
      .notNull()
      .references(() => topics.id),
    difficulty: difficulty().notNull(),
    questionCount: integer().notNull(),
  },
  (t) => [
    unique().on(t.assessmentVersionId, t.topicId, t.difficulty),
    check('blueprint_rules_count_check', sql`${t.questionCount} > 0`),
  ],
)

export const attempts = pgTable(
  'attempts',
  {
    id: id(),
    userId: userRef().notNull(),
    assessmentId: uuid().notNull(),
    /** Copy of the assessment's kind, so the index below can single out mocks. */
    kind: assessmentKind().notNull(),
    assessmentVersionId: uuid().notNull(),
    status: attemptStatus().notNull().default('in_progress'),
    startedAt: instant().notNull().defaultNow(),
    deadlineAt: instant(),
    closedAt: instant(),
  },
  (t) => [
    foreignKey({
      name: 'attempts_assessment_fk',
      columns: [t.assessmentId, t.kind],
      foreignColumns: [assessments.id, assessments.kind],
    }),
    foreignKey({
      name: 'attempts_version_fk',
      columns: [t.assessmentVersionId, t.assessmentId],
      foreignColumns: [assessmentVersions.id, assessmentVersions.assessmentId],
    }),
    uniqueIndex('attempts_one_active_mock')
      .on(t.userId, t.assessmentId)
      .where(sql`${t.status} = 'in_progress' and ${t.kind} = 'mock'`),
    index().on(t.userId, t.assessmentId, t.startedAt),
    index().on(t.assessmentVersionId),
    check('attempts_closed_check', sql`(${t.status} = 'in_progress') = (${t.closedAt} is null)`),
    check('attempts_deadline_check', sql`${t.deadlineAt} > ${t.startedAt}`),
  ],
)

/** The exact question version the student saw, in the order they saw it. */
export const attemptQuestions = pgTable(
  'attempt_questions',
  {
    id: id(),
    attemptId: uuid()
      .notNull()
      .references(() => attempts.id),
    questionVersionId: uuid()
      .notNull()
      .references(() => questionVersions.id),
    position: integer().notNull(),
  },
  (t) => [
    unique().on(t.attemptId, t.position),
    unique().on(t.attemptId, t.questionVersionId),
    index().on(t.questionVersionId),
  ],
)

export const answers = pgTable('answers', {
  attemptQuestionId: uuid()
    .primaryKey()
    .references(() => attemptQuestions.id),
  optionKey: text().notNull(),
  savedAt: instant().notNull().defaultNow(),
})

/** The primary key allows one result per attempt. */
export const results = pgTable(
  'results',
  {
    attemptId: uuid()
      .primaryKey()
      .references(() => attempts.id),
    score: integer().notNull(),
    maxScore: integer().notNull(),
    /** Empty when the version has no target. */
    passed: boolean(),
    createdAt: createdAt(),
  },
  (t) => [
    check('results_score_check', sql`${t.maxScore} > 0 and ${t.score} between 0 and ${t.maxScore}`),
  ],
)
