import {
  type LessonContent,
  type LessonView,
  type ModuleDetail,
  type Resource,
  type StudioLesson,
  type StudioLessonList,
  type Video,
  videoSchema,
} from '@exam-prep/contracts/catalog'
import { and, asc, desc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import type { Database } from '../../../core/database'
import { notFound } from '../../../core/errors'
import { schema } from '../../../db'
import { writeAudit } from '../../operations/audit'
import { planPublish } from '../domain/lesson'
import { catalogError } from './errors'
import { lockModule, nextPosition } from './structure'

const { lessons, lessonVersions, lessonVersionResources, resources, topics } = schema

type Lesson = typeof lessons.$inferSelect
type Version = typeof lessonVersions.$inferSelect

const readVideo = (version: Pick<Version, 'videoProvider' | 'videoKey'>): Video | null =>
  version.videoProvider === null
    ? null
    : videoSchema.parse({ provider: version.videoProvider, key: version.videoKey })

async function resourcesOf(db: Database, versionId: string): Promise<Resource[]> {
  return db
    .select({
      id: resources.id,
      title: resources.title,
      fileName: resources.fileName,
      contentType: resources.contentType,
      sizeBytes: resources.sizeBytes,
    })
    .from(lessonVersionResources)
    .innerJoin(resources, eq(resources.id, lessonVersionResources.resourceId))
    .where(eq(lessonVersionResources.lessonVersionId, versionId))
    .orderBy(asc(lessonVersionResources.position))
}

// What students see

export async function listPublishedLessons(
  db: Database,
  moduleId: string,
): Promise<ModuleDetail['lessons']> {
  return db
    .select({
      id: lessons.id,
      title: lessonVersions.title,
      topicId: lessonVersions.topicId,
      masteryPercent: lessons.masteryPercent,
      hasVideo: sql<boolean>`${lessonVersions.videoKey} is not null`,
    })
    .from(lessons)
    .innerJoin(lessonVersions, eq(lessonVersions.id, lessons.publishedVersionId))
    .where(and(eq(lessons.moduleId, moduleId), eq(lessons.status, 'published')))
    .orderBy(asc(lessons.position), asc(lessons.id))
}

export interface LessonWithVersion {
  lesson: Lesson
  version: Version
}

/** Drafts and archived lessons look missing. */
export async function findPublishedLesson(
  db: Database,
  lessonId: string,
): Promise<LessonWithVersion> {
  const [found] = await db
    .select({ lesson: lessons, version: lessonVersions })
    .from(lessons)
    .innerJoin(lessonVersions, eq(lessonVersions.id, lessons.publishedVersionId))
    .where(and(eq(lessons.id, lessonId), eq(lessons.status, 'published')))
  if (!found) throw notFound()
  return found
}

/** The only place that builds what a student receives, so paid content cannot slip out elsewhere. */
export async function viewLesson(
  db: Database,
  { lesson, version }: LessonWithVersion,
  hasAccess: boolean,
): Promise<LessonView> {
  return {
    id: lesson.id,
    versionId: version.id,
    moduleId: lesson.moduleId,
    title: version.title,
    topicId: version.topicId,
    masteryPercent: lesson.masteryPercent,
    video: readVideo(version),
    paidContent: hasAccess
      ? {
          explanation: version.explanation,
          glossary: version.glossary,
          resources: await resourcesOf(db, version.id),
        }
      : null,
  }
}

export async function versionHasResource(db: Database, versionId: string, resourceId: string) {
  const rows = await db
    .select({ id: lessonVersionResources.resourceId })
    .from(lessonVersionResources)
    .where(
      and(
        eq(lessonVersionResources.lessonVersionId, versionId),
        eq(lessonVersionResources.resourceId, resourceId),
      ),
    )
  return rows.length > 0
}

// Studio

export async function listStudioLessons(
  db: Database,
  moduleId: string,
): Promise<StudioLessonList['lessons']> {
  const draft = alias(lessonVersions, 'draft')
  const published = alias(lessonVersions, 'published')
  return db
    .select({
      id: lessons.id,
      status: lessons.status,
      title: sql<string>`coalesce(${draft.title}, ${published.title})`,
      masteryPercent: lessons.masteryPercent,
      hasDraft: sql<boolean>`${draft.id} is not null`,
    })
    .from(lessons)
    .leftJoin(draft, and(eq(draft.lessonId, lessons.id), isNull(draft.publishedAt)))
    .leftJoin(published, eq(published.id, lessons.publishedVersionId))
    .where(eq(lessons.moduleId, moduleId))
    .orderBy(asc(lessons.position), asc(lessons.id))
}

async function findLesson(db: Database, lessonId: string) {
  const [lesson] = await db.select().from(lessons).where(eq(lessons.id, lessonId))
  if (!lesson) throw notFound()
  return lesson
}

/** Changes to one lesson wait for each other, so two people cannot open two drafts. */
async function lockLesson(tx: Database, lessonId: string) {
  const [lesson] = await tx.select().from(lessons).where(eq(lessons.id, lessonId)).for('update')
  if (!lesson) throw notFound()
  return lesson
}

async function findDraft(db: Database, lessonId: string) {
  const [draft] = await db
    .select()
    .from(lessonVersions)
    .where(and(eq(lessonVersions.lessonId, lessonId), isNull(lessonVersions.publishedAt)))
  return draft
}

async function findVersion(db: Database, lessonId: string, versionId: string) {
  const [version] = await db
    .select()
    .from(lessonVersions)
    .where(and(eq(lessonVersions.id, versionId), eq(lessonVersions.lessonId, lessonId)))
  if (!version) throw notFound()
  return version
}

const studioVersion = async (db: Database, version: Version) => ({
  id: version.id,
  versionNumber: version.versionNumber,
  title: version.title,
  topicId: version.topicId,
  video: readVideo(version),
  explanation: version.explanation,
  glossary: version.glossary,
  resources: await resourcesOf(db, version.id),
})

export async function readStudioLesson(db: Database, lessonId: string): Promise<StudioLesson> {
  const lesson = await findLesson(db, lessonId)
  const draft = await findDraft(db, lessonId)
  const history = await db
    .select({
      id: lessonVersions.id,
      versionNumber: lessonVersions.versionNumber,
      title: lessonVersions.title,
      publishedAt: lessonVersions.publishedAt,
    })
    .from(lessonVersions)
    .where(and(eq(lessonVersions.lessonId, lessonId), isNotNull(lessonVersions.publishedAt)))
    .orderBy(desc(lessonVersions.versionNumber))
  return {
    id: lesson.id,
    moduleId: lesson.moduleId,
    status: lesson.status,
    masteryPercent: lesson.masteryPercent,
    draft: draft ? await studioVersion(db, draft) : null,
    published: lesson.publishedVersionId
      ? await studioVersion(db, await findVersion(db, lessonId, lesson.publishedVersionId))
      : null,
    history: history.flatMap(({ publishedAt, ...version }) =>
      publishedAt ? [{ ...version, publishedAt: publishedAt.toISOString() }] : [],
    ),
  }
}

export async function findPreview(
  db: Database,
  lessonId: string,
  versionId?: string,
): Promise<LessonWithVersion> {
  const lesson = await findLesson(db, lessonId)
  if (versionId) return { lesson, version: await findVersion(db, lessonId, versionId) }
  const draft = await findDraft(db, lessonId)
  if (draft) return { lesson, version: draft }
  if (!lesson.publishedVersionId) throw notFound()
  return { lesson, version: await findVersion(db, lessonId, lesson.publishedVersionId) }
}

export async function createLesson(
  db: Database,
  moduleId: string,
  input: { title: string; masteryPercent: number },
  userId: string,
) {
  return db.transaction(async (tx) => {
    await lockModule(tx, moduleId)
    const position = await nextPosition(tx, lessons, eq(lessons.moduleId, moduleId))
    const [lesson] = await tx
      .insert(lessons)
      .values({ moduleId, position, masteryPercent: input.masteryPercent, createdBy: userId })
      .returning({ id: lessons.id })
    if (!lesson) throw new Error('The lesson was not saved')
    await tx
      .insert(lessonVersions)
      .values({ lessonId: lesson.id, versionNumber: 1, title: input.title, createdBy: userId })
    return lesson
  })
}

export async function updateLesson(db: Database, lessonId: string, masteryPercent: number) {
  const rows = await db
    .update(lessons)
    .set({ masteryPercent })
    .where(eq(lessons.id, lessonId))
    .returning({ id: lessons.id })
  if (rows.length === 0) throw notFound()
}

/** Replaces the draft, or opens a new one when the lesson has only published versions. */
export async function saveDraft(
  db: Database,
  lessonId: string,
  content: LessonContent,
  userId: string,
) {
  await db.transaction(async (tx) => {
    const lesson = await lockLesson(tx, lessonId)
    const { title, topicId, video, explanation, glossary, resourceIds } = content

    if (topicId) {
      const found = await tx
        .select({ id: topics.id })
        .from(topics)
        .where(and(eq(topics.id, topicId), eq(topics.moduleId, lesson.moduleId)))
      if (found.length === 0) {
        throw catalogError(422, 'topic_not_in_module', 'The topic is not in this module')
      }
    }
    if (resourceIds.length > 0) {
      const found = await tx
        .select({ id: resources.id })
        .from(resources)
        .where(inArray(resources.id, resourceIds))
      if (found.length !== resourceIds.length) {
        throw catalogError(422, 'resource_not_found', 'A file does not exist')
      }
    }

    const values = {
      title,
      topicId,
      videoProvider: video?.provider ?? null,
      videoKey: video?.key ?? null,
      explanation,
      glossary,
    }
    let versionId = (await findDraft(tx, lessonId))?.id
    if (versionId) {
      await tx.update(lessonVersions).set(values).where(eq(lessonVersions.id, versionId))
      await tx
        .delete(lessonVersionResources)
        .where(eq(lessonVersionResources.lessonVersionId, versionId))
    } else {
      const [created] = await tx
        .insert(lessonVersions)
        .values({
          ...values,
          lessonId,
          createdBy: userId,
          versionNumber: sql`(select max(version_number) + 1 from lesson_versions where lesson_id = ${lessonId})`,
        })
        .returning({ id: lessonVersions.id })
      if (!created) throw new Error('The draft was not saved')
      versionId = created.id
    }
    const lessonVersionId = versionId
    if (resourceIds.length > 0) {
      await tx
        .insert(lessonVersionResources)
        .values(
          resourceIds.map((resourceId, position) => ({ lessonVersionId, resourceId, position })),
        )
    }
  })
}

export async function publishLesson(db: Database, lessonId: string, userId: string) {
  await db.transaction(async (tx) => {
    const lesson = await lockLesson(tx, lessonId)
    const plan = planPublish({
      status: lesson.status,
      draftVersionId: (await findDraft(tx, lessonId))?.id ?? null,
      publishedVersionId: lesson.publishedVersionId,
    })
    if (plan.kind === 'nothing_to_publish') {
      throw catalogError(409, 'nothing_to_publish', 'The lesson has no changes to publish')
    }
    if (plan.kind === 'publish_draft') {
      await tx
        .update(lessonVersions)
        .set({ publishedAt: new Date(), publishedBy: userId })
        .where(eq(lessonVersions.id, plan.versionId))
    }
    await tx
      .update(lessons)
      .set({ status: 'published', publishedVersionId: plan.versionId })
      .where(eq(lessons.id, lessonId))
    await writeAudit(tx, {
      actorId: userId,
      action: 'lesson.published',
      entityType: 'lesson',
      entityId: lessonId,
      reason: null,
      details: { versionId: plan.versionId, previousVersionId: lesson.publishedVersionId },
    })
  })
}

/** Repeating it changes nothing. Versions, progress and results stay. */
export async function archiveLesson(db: Database, lessonId: string, userId: string) {
  await db.transaction(async (tx) => {
    const lesson = await lockLesson(tx, lessonId)
    if (lesson.status === 'archived') return
    await tx.update(lessons).set({ status: 'archived' }).where(eq(lessons.id, lessonId))
    await writeAudit(tx, {
      actorId: userId,
      action: 'lesson.archived',
      entityType: 'lesson',
      entityId: lessonId,
      reason: null,
      details: { versionId: lesson.publishedVersionId },
    })
  })
}
