import type {
  LessonProgress,
  Progress,
  SaveVideoPosition,
} from '@exam-prep/contracts/learning-progress'
import { and, asc, eq, isNull, type SQL, sql } from 'drizzle-orm'
import type { Database } from '../../../core/database'
import { AppError, notFound } from '../../../core/errors'
import { schema } from '../../../db'
import { closeOverdue } from '../../assessment/attempts'
import { masteryOf } from '../domain/progress'

const { courses, lessonProgress, lessons, lessonVersions, modules, videoPositions } = schema

const hasTest = sql<boolean>`exists (
  select 1 from assessments a
  where a.lesson_id = ${lessons.id} and a.kind = 'practice' and a.status = 'published'
)`

/**
 * Counted from the attempts each time, so a changed mastery level applies at once. The division
 * rounds down, which cannot lift a score to a whole level it did not reach.
 */
const bestPercentOf = (userId: string) => sql<number | null>`(
  select max(r.score * 100 / r.max_score)
  from attempts t
  join assessments a on a.id = t.assessment_id
  join results r on r.attempt_id = t.id
  where t.user_id = ${userId} and a.lesson_id = ${lessons.id} and a.kind = 'practice'
)`

/** Published lessons in the course's order, with what the student did in them. */
export async function loadLessons(db: Database, userId: string, where?: SQL) {
  const rows = await db
    .select({
      id: lessons.id,
      moduleId: lessons.moduleId,
      versionId: lessonVersions.id,
      title: lessonVersions.title,
      videoKey: lessonVersions.videoKey,
      masteryPercent: lessons.masteryPercent,
      startedAt: lessonProgress.startedAt,
      completedAt: lessonProgress.completedAt,
      hasTest,
      bestPercent: bestPercentOf(userId),
    })
    .from(lessons)
    .innerJoin(lessonVersions, eq(lessonVersions.id, lessons.publishedVersionId))
    .innerJoin(modules, eq(modules.id, lessons.moduleId))
    .innerJoin(courses, eq(courses.id, modules.courseId))
    .leftJoin(
      lessonProgress,
      and(eq(lessonProgress.lessonId, lessons.id), eq(lessonProgress.userId, userId)),
    )
    .where(and(eq(lessons.status, 'published'), where))
    .orderBy(
      asc(courses.position),
      asc(courses.id),
      asc(modules.position),
      asc(modules.id),
      asc(lessons.position),
      asc(lessons.id),
    )
  return rows.map(({ masteryPercent, hasTest, bestPercent, ...lesson }) => ({
    ...lesson,
    mastery: masteryOf(masteryPercent, hasTest, bestPercent),
  }))
}

type LoadedLesson = Awaited<ReturnType<typeof loadLessons>>[number]

const viewProgress = ({ id, startedAt, completedAt, mastery }: LoadedLesson) => ({
  lessonId: id,
  startedAt: startedAt?.toISOString() ?? null,
  completedAt: completedAt?.toISOString() ?? null,
  mastery,
})

/** Drafts and archived lessons look missing. */
async function findLesson(db: Database, userId: string, lessonId: string) {
  const [lesson] = await loadLessons(db, userId, eq(lessons.id, lessonId))
  if (!lesson) throw notFound()
  return lesson
}

/** Saves that the student was in the lesson. The first start stays. */
export async function openLesson(
  db: Database,
  userId: string,
  lessonId: string,
): Promise<LessonProgress> {
  const { versionId: lessonVersionId } = await findLesson(db, userId, lessonId)
  await db
    .insert(lessonProgress)
    .values({ userId, lessonId, lessonVersionId })
    .onConflictDoUpdate({
      target: [lessonProgress.userId, lessonProgress.lessonId],
      set: { lessonVersionId, updatedAt: sql`now()` },
    })
  return readLesson(db, userId, lessonId)
}

/** Repeating it changes nothing. Neither access nor a score is needed. */
export async function completeLesson(db: Database, userId: string, lessonId: string) {
  const { versionId: lessonVersionId, moduleId } = await findLesson(db, userId, lessonId)
  const completed = await db
    .insert(lessonProgress)
    .values({ userId, lessonId, lessonVersionId, completedAt: sql`now()` })
    .onConflictDoUpdate({
      target: [lessonProgress.userId, lessonProgress.lessonId],
      set: { lessonVersionId, completedAt: sql`now()`, updatedAt: sql`now()` },
      setWhere: isNull(lessonProgress.completedAt),
    })
    .returning({ lessonId: lessonProgress.lessonId })
  return {
    progress: await readLesson(db, userId, lessonId),
    moduleId,
    isNew: completed.length > 0,
  }
}

async function readLesson(db: Database, userId: string, lessonId: string): Promise<LessonProgress> {
  await closeOverdue(db, userId)
  const lesson = await findLesson(db, userId, lessonId)
  const [position] = await db
    .select()
    .from(videoPositions)
    .where(and(eq(videoPositions.userId, userId), eq(videoPositions.lessonId, lessonId)))
  const isCurrent = position?.videoKey === lesson.videoKey
  return { ...viewProgress(lesson), videoSeconds: position && isCurrent ? position.seconds : null }
}

export async function saveVideoPosition(
  db: Database,
  userId: string,
  lessonId: string,
  { videoKey, seconds }: SaveVideoPosition,
) {
  const lesson = await findLesson(db, userId, lessonId)
  if (lesson.videoKey !== videoKey) {
    throw new AppError(409, 'video_changed', 'The lesson has another video')
  }
  await db
    .insert(videoPositions)
    .values({ userId, lessonId, videoKey, seconds })
    .onConflictDoUpdate({
      target: [videoPositions.userId, videoPositions.lessonId],
      set: { videoKey, seconds, updatedAt: sql`now()` },
    })
}

/** Also lists modules that have no lessons yet. */
export async function readProgress(
  db: Database,
  userId: string,
  moduleId?: string,
): Promise<Progress> {
  await closeOverdue(db, userId)
  const found = await db
    .select({ id: modules.id })
    .from(modules)
    .innerJoin(courses, eq(courses.id, modules.courseId))
    .where(moduleId ? eq(modules.id, moduleId) : undefined)
    .orderBy(asc(courses.position), asc(courses.id), asc(modules.position), asc(modules.id))
  if (moduleId && found.length === 0) throw notFound()
  const rows = await loadLessons(db, userId, moduleId ? eq(lessons.moduleId, moduleId) : undefined)
  return {
    modules: found.map(({ id }) => {
      const own = rows.filter((lesson) => lesson.moduleId === id)
      return {
        moduleId: id,
        lessonCount: own.length,
        completedCount: own.filter((lesson) => lesson.completedAt).length,
        testedCount: own.filter((lesson) => lesson.mastery).length,
        masteredCount: own.filter((lesson) => lesson.mastery?.isMastered).length,
        lessons: own.map(viewProgress),
      }
    }),
  }
}
