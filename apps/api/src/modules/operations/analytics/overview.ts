import type { AnalyticsOverview } from '@exam-prep/contracts/analytics'
import {
  and,
  asc,
  count,
  countDistinct,
  eq,
  inArray,
  isNotNull,
  or,
  type SQL,
  sql,
} from 'drizzle-orm'
import type { Database } from '../../../core/database'
import { schema } from '../../../db'
import { learningEvents, type Period, periodsOf, shareOf } from '../domain/analytics'
import { during, isStudent } from './shared'

const {
  analyticsEvents,
  assessments,
  attempts,
  courses,
  lessonProgress,
  lessons,
  modules,
  results,
  users,
} = schema

async function readActivation(db: Database, period: Period) {
  const finishedLesson = db
    .select({ userId: lessonProgress.userId })
    .from(lessonProgress)
    .where(isNotNull(lessonProgress.completedAt))
  const finishedTest = db
    .select({ userId: attempts.userId })
    .from(attempts)
    .where(isNotNull(attempts.closedAt))
  const joined = and(during(users.createdAt, period), isStudent(db, users.id))
  const [total, activated] = await Promise.all([
    db.$count(users, joined),
    db.$count(
      users,
      and(joined, or(inArray(users.id, finishedLesson), inArray(users.id, finishedTest))),
    ),
  ])
  return shareOf(activated, total)
}

async function readLessonCompletion(db: Database, period: Period) {
  const [row] = await db
    .select({ started: count(), completed: count(lessonProgress.completedAt) })
    .from(lessonProgress)
    .where(and(during(lessonProgress.startedAt, period), isStudent(db, lessonProgress.userId)))
  return shareOf(row?.completed ?? 0, row?.started ?? 0)
}

/** Each attempt weighs the same, however many questions it had. */
const averagePercent = sql<number | null>`
  floor(avg(${results.score} * 100.0 / ${results.maxScore}))::int`

async function readTests(db: Database, period: Period): Promise<AnalyticsOverview['tests']> {
  const rows = await db
    .select({
      kind: attempts.kind,
      finished: count(),
      averagePercent,
      withTarget: count(results.passed),
      passed: sql`count(*) filter (where ${results.passed})`.mapWith(Number),
    })
    .from(attempts)
    .innerJoin(results, eq(results.attemptId, attempts.id))
    .where(and(during(attempts.closedAt, period), isStudent(db, attempts.userId)))
    .groupBy(attempts.kind)
  const of = (kind: (typeof rows)[number]['kind']) => {
    const row = rows.find((item) => item.kind === kind)
    return {
      finished: row?.finished ?? 0,
      averagePercent: row?.averagePercent ?? null,
      passed: shareOf(row?.passed ?? 0, row?.withTarget ?? 0),
    }
  }
  return { practice: of('practice'), mock: of('mock') }
}

const wasActive = (period: Period) =>
  and(inArray(analyticsEvents.name, learningEvents), during(analyticsEvents.occurredAt, period))

async function readRetention(db: Database, current: Period, previous: Period) {
  const activeNow = db
    .select({ userId: analyticsEvents.userId })
    .from(analyticsEvents)
    .where(wasActive(current))
  const countBefore = async (filter?: SQL) => {
    const [row] = await db
      .select({ students: countDistinct(analyticsEvents.userId) })
      .from(analyticsEvents)
      .where(and(wasActive(previous), isStudent(db, analyticsEvents.userId), filter))
    return row?.students ?? 0
  }
  const [total, returned] = await Promise.all([
    countBefore(),
    countBefore(inArray(analyticsEvents.userId, activeNow)),
  ])
  return shareOf(returned, total)
}

async function readModules(db: Database, period: Period): Promise<AnalyticsOverview['modules']> {
  const eventModule = sql<string>`${analyticsEvents.properties} ->> 'moduleId'`
  const [all, active, completed, finished] = await Promise.all([
    db
      .select({ moduleId: modules.id, title: modules.title })
      .from(modules)
      .innerJoin(courses, eq(courses.id, modules.courseId))
      .orderBy(asc(courses.position), asc(courses.id), asc(modules.position), asc(modules.id)),
    db
      .select({ moduleId: eventModule, students: countDistinct(analyticsEvents.userId) })
      .from(analyticsEvents)
      .where(and(wasActive(period), isStudent(db, analyticsEvents.userId)))
      // By position: the expression has a parameter, so repeating it would not match.
      .groupBy(sql`1`),
    db
      .select({ moduleId: lessons.moduleId, lessons: count() })
      .from(lessonProgress)
      .innerJoin(lessons, eq(lessons.id, lessonProgress.lessonId))
      .where(and(during(lessonProgress.completedAt, period), isStudent(db, lessonProgress.userId)))
      .groupBy(lessons.moduleId),
    db
      .select({ moduleId: assessments.moduleId, tests: count(), averagePercent })
      .from(attempts)
      .innerJoin(results, eq(results.attemptId, attempts.id))
      .innerJoin(assessments, eq(assessments.id, attempts.assessmentId))
      .where(and(during(attempts.closedAt, period), isStudent(db, attempts.userId)))
      .groupBy(assessments.moduleId),
  ])
  return all.map(({ moduleId, title }) => {
    const tests = finished.find((row) => row.moduleId === moduleId)
    return {
      moduleId,
      title,
      activeStudents: active.find((row) => row.moduleId === moduleId)?.students ?? 0,
      lessonsCompleted: completed.find((row) => row.moduleId === moduleId)?.lessons ?? 0,
      testsFinished: tests?.tests ?? 0,
      averagePercent: tests?.averagePercent ?? null,
    }
  })
}

export async function readOverview(
  db: Database,
  days: number,
  now: Date,
): Promise<AnalyticsOverview> {
  const { current, previous } = periodsOf(days, now)
  const [activation, lessonCompletion, tests, retention, moduleActivity] = await Promise.all([
    readActivation(db, current),
    readLessonCompletion(db, current),
    readTests(db, current),
    readRetention(db, current, previous),
    readModules(db, current),
  ])
  return { activation, lessonCompletion, tests, retention, modules: moduleActivity }
}
