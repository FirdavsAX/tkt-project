import { sql } from 'drizzle-orm'
import {
  type AnyPgColumn,
  bigint,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { contentStatus, createdAt, id, instant, position, updatedAt } from './columns'
import { userRef } from './identity'

export const courses = pgTable('courses', {
  id: id(),
  slug: text().notNull().unique(),
  title: text().notNull(),
  description: text(),
  position: position(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
})

export const modules = pgTable(
  'modules',
  {
    id: id(),
    courseId: uuid()
      .notNull()
      .references(() => courses.id),
    slug: text().notNull(),
    title: text().notNull(),
    description: text(),
    position: position(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [unique().on(t.courseId, t.slug)],
)

export const topics = pgTable(
  'topics',
  {
    id: id(),
    moduleId: uuid()
      .notNull()
      .references(() => modules.id),
    title: text().notNull(),
    position: position(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [unique().on(t.moduleId, t.title)],
)

export const lessons = pgTable(
  'lessons',
  {
    id: id(),
    moduleId: uuid()
      .notNull()
      .references(() => modules.id),
    status: contentStatus().notNull().default('draft'),
    publishedVersionId: uuid(),
    position: position(),
    masteryPercent: integer().notNull(),
    createdBy: userRef(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index().on(t.moduleId, t.position),
    foreignKey({
      name: 'lessons_published_version_fk',
      columns: [t.publishedVersionId, t.id],
      foreignColumns: [lessonVersions.id, lessonVersions.lessonId],
    }),
    check(
      'lessons_published_check',
      sql`${t.status} <> 'published' or ${t.publishedVersionId} is not null`,
    ),
    check('lessons_mastery_check', sql`${t.masteryPercent} between 1 and 100`),
  ],
)

/** A version without `publishedAt` is the draft. A published version never changes. */
export const lessonVersions = pgTable(
  'lesson_versions',
  {
    id: id(),
    lessonId: uuid()
      .notNull()
      .references((): AnyPgColumn => lessons.id),
    versionNumber: integer().notNull(),
    title: text().notNull(),
    topicId: uuid().references(() => topics.id),
    /** Free for every signed-in student, unlike the explanation, glossary and resources. */
    videoProvider: text(),
    videoKey: text(),
    explanation: text(),
    glossary: jsonb().$type<{ term: string; definition: string }[]>().notNull().default([]),
    createdBy: userRef(),
    publishedBy: userRef(),
    publishedAt: instant(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique().on(t.lessonId, t.versionNumber),
    unique().on(t.id, t.lessonId),
    uniqueIndex('lesson_versions_one_draft').on(t.lessonId).where(sql`${t.publishedAt} is null`),
    check(
      'lesson_versions_video_check',
      sql`(${t.videoProvider} is null) = (${t.videoKey} is null)`,
    ),
  ],
)

/** A private file. The API checks access before it signs a link. */
export const resources = pgTable('resources', {
  id: id(),
  title: text().notNull(),
  objectKey: text().notNull().unique(),
  fileName: text().notNull(),
  contentType: text().notNull(),
  sizeBytes: bigint({ mode: 'number' }).notNull(),
  createdBy: userRef(),
  createdAt: createdAt(),
})

export const lessonVersionResources = pgTable(
  'lesson_version_resources',
  {
    lessonVersionId: uuid()
      .notNull()
      .references(() => lessonVersions.id, { onDelete: 'cascade' }),
    resourceId: uuid()
      .notNull()
      .references(() => resources.id),
    position: position(),
  },
  (t) => [primaryKey({ columns: [t.lessonVersionId, t.resourceId] }), index().on(t.resourceId)],
)
