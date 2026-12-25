import type {
  AnalyticsOverview,
  AnalyticsSales,
  QuestionResults,
} from '@exam-prep/contracts/analytics'
import { eq } from 'drizzle-orm'
import { beforeAll, expect, test } from 'vitest'
import type { CurrentUser, Role } from '../../../core/services'
import { createTestApp, createTestUser } from '../../../core/testing'
import { schema } from '../../../db'
import { createTestDatabase, type TestDatabase } from '../../../db/testing'

const path = '/v1/operations/analytics'
const {
  accessGrants,
  analyticsEvents,
  answers,
  assessments,
  assessmentVersions,
  attemptQuestions,
  attempts,
  courses,
  lessonProgress,
  lessons,
  lessonVersions,
  modules,
  prices,
  products,
  purchaseRequests,
  questions,
  questionVersions,
  results,
  topics,
  users,
} = schema

const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000)

let db: TestDatabase
let request: ReturnType<typeof createTestApp>['request']
let methodist: CurrentUser
let admin: CurrentUser
let moduleIds: string[]
let questionIds: string[]

const only = <Row>([row]: Row[]) => {
  if (!row) throw new Error('Nothing was saved')
  return row
}

async function read<T>(user: CurrentUser, address: string): Promise<T> {
  const response = await request(`${path}${address}`, { user })
  expect(response.status).toBe(200)
  return (await response.json()) as T
}

/**
 * The sample. Every expected number below is counted by hand from this table (30 days).
 *
 * | Who       | Joined | Lessons                       | Tests (score of 2)            | Active before | Access      |
 * | anna      | 10     | 1 finished, 2 opened          | practice 2, practice 1        | no            | paid        |
 * | bek       | 20     | 1 opened                      | mock 1, still open practice   | no            | free code   |
 * | dina      | 5      | none                          | none                          | no            | paid, taken |
 * | eldor     | 50     | 1 finished 40 days ago        | mock 2                        | yes           | gift        |
 * | farida    | 50     | none                          | practice 0, 40 days ago       | yes           | none        |
 * | methodist | 10     | 1 finished                    | practice 0                    | yes           | gift        |
 */
beforeAll(async () => {
  db = await createTestDatabase()
  request = createTestApp({ db }).request

  const join = async (days: number, ...roles: Role[]) => {
    const user = await createTestUser(db, ...roles)
    await db
      .update(users)
      .set({ createdAt: daysAgo(days) })
      .where(eq(users.id, user.id))
    return user
  }
  admin = await join(10, 'admin')
  methodist = await join(10, 'student', 'methodist')
  const anna = await join(10, 'student')
  const bek = await join(20, 'student')
  const dina = await join(5, 'student')
  const eldor = await join(50, 'student')
  const farida = await join(50, 'student')

  const course = only(
    await db.insert(courses).values({ slug: 'course', title: 'Course' }).returning(),
  )
  const savedModules = await db
    .insert(modules)
    .values(
      ['One', 'Two'].map((title, position) => ({
        courseId: course.id,
        slug: title.toLowerCase(),
        title,
        position,
      })),
    )
    .returning()
  moduleIds = savedModules.map(({ id }) => id)
  const [one = '', two = ''] = moduleIds

  const addLesson = async (moduleId: string) => {
    const lesson = only(
      await db.insert(lessons).values({ moduleId, masteryPercent: 50 }).returning(),
    )
    const version = only(
      await db
        .insert(lessonVersions)
        .values({ lessonId: lesson.id, versionNumber: 1, title: 'Lesson' })
        .returning(),
    )
    return { moduleId, lessonId: lesson.id, lessonVersionId: version.id }
  }
  const firstLesson = await addLesson(one)
  const secondLesson = await addLesson(two)

  const event = (
    { id: userId }: CurrentUser,
    name: 'session_started' | 'lesson_opened' | 'attempt_submitted',
    moduleId: string,
    days: number,
  ) =>
    db
      .insert(analyticsEvents)
      .values({ userId, name, properties: { moduleId }, occurredAt: daysAgo(days) })
  const study = async (
    user: CurrentUser,
    { moduleId, ...lesson }: typeof firstLesson,
    started: number,
    completed?: number,
  ) => {
    await db.insert(lessonProgress).values({
      ...lesson,
      userId: user.id,
      startedAt: daysAgo(started),
      completedAt: completed === undefined ? null : daysAgo(completed),
    })
    await event(user, 'lesson_opened', moduleId, started)
  }
  await study(anna, firstLesson, 9, 8)
  await study(anna, secondLesson, 7)
  await study(bek, firstLesson, 19)
  await study(eldor, firstLesson, 41, 40)
  await study(methodist, firstLesson, 9, 8)

  const topic = only(await db.insert(topics).values({ moduleId: one, title: 'Topic' }).returning())
  const addVersion = async (questionId: string, versionNumber: number, prompt: string) => {
    const version = only(
      await db
        .insert(questionVersions)
        .values({
          questionId,
          versionNumber,
          prompt,
          topicId: topic.id,
          difficulty: 'easy',
          options: [
            { key: 'A', text: 'Right' },
            { key: 'B', text: 'Wrong' },
          ],
          correctOptionKey: 'A',
          explanation: 'Because',
          isOriginal: true,
          contentHash: prompt,
          publishedAt: daysAgo(60),
        })
        .returning(),
    )
    await db
      .update(questions)
      .set({ status: 'published', publishedVersionId: version.id })
      .where(eq(questions.id, questionId))
    return version.id
  }
  const savedQuestions = await db
    .insert(questions)
    .values([one, one].map((moduleId) => ({ moduleId, type: 'multiple_choice' as const })))
    .returning()
  questionIds = savedQuestions.map(({ id }) => id)
  const [firstQuestion = '', secondQuestion = ''] = questionIds
  const oldVersion = await addVersion(firstQuestion, 1, 'First, old')
  const versions = [
    await addVersion(firstQuestion, 2, 'First'),
    await addVersion(secondQuestion, 1, 'Second'),
  ]

  const addTest = async (kind: 'practice' | 'mock', moduleId: string, passScore: number | null) => {
    const test = only(await db.insert(assessments).values({ kind, moduleId }).returning())
    const version = only(
      await db
        .insert(assessmentVersions)
        .values({
          assessmentId: test.id,
          versionNumber: 1,
          title: 'Test',
          questionCount: 2,
          passScore,
        })
        .returning(),
    )
    return { kind, assessmentId: test.id, assessmentVersionId: version.id, moduleId, passScore }
  }
  const practice = await addTest('practice', one, null)
  const mock = await addTest('mock', two, 2)

  /** One letter per question, `-` for no answer. */
  const take = async (
    user: CurrentUser,
    { moduleId, passScore, ...test }: typeof practice,
    days: number,
    given: string,
    asked = versions,
  ) => {
    const attempt = only(
      await db
        .insert(attempts)
        .values({
          ...test,
          userId: user.id,
          status: 'submitted',
          startedAt: daysAgo(days),
          closedAt: daysAgo(days),
        })
        .returning(),
    )
    for (const [position, questionVersionId] of asked.entries()) {
      const question = only(
        await db
          .insert(attemptQuestions)
          .values({ attemptId: attempt.id, questionVersionId, position })
          .returning(),
      )
      const optionKey = given[position] ?? '-'
      if (optionKey !== '-') {
        await db.insert(answers).values({ attemptQuestionId: question.id, optionKey })
      }
    }
    const score = [...given].filter((key) => key === 'A').length
    const passed = passScore === null ? null : score >= passScore
    await db.insert(results).values({ attemptId: attempt.id, score, maxScore: 2, passed })
    await event(user, 'attempt_submitted', moduleId, days)
  }
  await take(anna, practice, 6, 'AA')
  await take(anna, practice, 5, 'BA')
  await take(bek, mock, 4, '-A')
  await take(eldor, mock, 3, 'AA', [oldVersion, versions[1] ?? ''])
  await take(farida, practice, 40, 'BB')
  await take(methodist, practice, 40, 'BB')
  await take(methodist, practice, 2, 'BB')
  const { moduleId: _, passScore: __, ...open } = practice
  await db.insert(attempts).values({ ...open, userId: bek.id, startedAt: daysAgo(1) })
  // Signing in is not learning, so Farida does not come back with it.
  await event(farida, 'session_started', one, 1)

  const product = only(await db.insert(products).values({ name: 'One' }).returning())
  const price = only(
    await db.insert(prices).values({ productId: product.id, amount: 1000 }).returning(),
  )
  const buy = async (user: CurrentUser, source: 'manual_payment' | 'promo_code', days: number) => {
    const purchase = only(
      await db
        .insert(purchaseRequests)
        .values({
          userId: user.id,
          productId: product.id,
          priceId: price.id,
          listAmount: 1000,
          finalAmount: source === 'promo_code' ? 0 : 1000,
          status: 'confirmed',
          expiresAt: daysAgo(days),
          closedAt: daysAgo(days),
        })
        .returning(),
    )
    return only(
      await db
        .insert(accessGrants)
        .values({
          userId: user.id,
          productId: product.id,
          purchaseRequestId: purchase.id,
          source,
          grantedAt: daysAgo(days),
        })
        .returning(),
    )
  }
  await buy(anna, 'manual_payment', 8)
  await buy(bek, 'promo_code', 18)
  const refunded = await buy(dina, 'manual_payment', 4)
  await db
    .update(accessGrants)
    .set({
      status: 'revoked',
      revokedBy: admin.id,
      revokedAt: daysAgo(3),
      revokeReason: 'Refund',
    })
    .where(eq(accessGrants.id, refunded.id))
  await db.insert(accessGrants).values(
    [eldor, methodist].map((user) => ({
      userId: user.id,
      productId: product.id,
      source: 'admin' as const,
      grantedBy: admin.id,
      reason: 'Gift',
      grantedAt: daysAgo(2),
    })),
  )
})

test('the overview equals the numbers counted by hand', async () => {
  expect(await read<AnalyticsOverview>(methodist, '/overview')).toEqual({
    // Anna and Bek of Anna, Bek and Dina.
    activation: { count: 2, total: 3, percent: 66 },
    // One of Anna's two lessons, and Bek's one is not finished.
    lessonCompletion: { count: 1, total: 3, percent: 33 },
    tests: {
      // 100% and 50%.
      practice: {
        finished: 2,
        averagePercent: 75,
        passed: { count: 0, total: 0, percent: null },
      },
      // 50% and 100%, with a target of 2 points.
      mock: { finished: 2, averagePercent: 75, passed: { count: 1, total: 2, percent: 50 } },
    },
    // Eldor of Eldor and Farida.
    retention: { count: 1, total: 2, percent: 50 },
    modules: [
      {
        moduleId: moduleIds[0],
        title: 'One',
        // Anna and Bek.
        activeStudents: 2,
        lessonsCompleted: 1,
        testsFinished: 2,
        averagePercent: 75,
      },
      {
        moduleId: moduleIds[1],
        title: 'Two',
        // Anna, Bek and Eldor.
        activeStudents: 3,
        lessonsCompleted: 0,
        testsFinished: 2,
        averagePercent: 75,
      },
    ],
  })
})

test('a shorter period leaves out what is older', async () => {
  const week = await read<AnalyticsOverview>(admin, '/overview?days=7')
  // Only Dina joined, and she has not started.
  expect(week.activation).toEqual({ count: 0, total: 1, percent: 0 })
  // Of the week before, Anna was active and is again.
  expect(week.retention).toEqual({ count: 1, total: 1, percent: 100 })
  const quarter = await read<AnalyticsOverview>(admin, '/overview?days=90')
  // Farida's 0% joins 100% and 50%.
  expect(quarter.tests.practice).toMatchObject({ finished: 3, averagePercent: 50 })
  expect(quarter.retention).toEqual({ count: 0, total: 0, percent: null })
})

test('conversion counts paid access that was not taken back', async () => {
  expect(await read<AnalyticsSales>(admin, '/sales')).toEqual({
    // Anna. Bek's was free and Dina's was revoked.
    conversion: { count: 1, total: 3, percent: 33 },
    grants: [
      { source: 'manual_payment', count: 1 },
      { source: 'promo_code', count: 1 },
      { source: 'admin', count: 1 },
    ],
  })
})

test('question results count the published version, and can be sorted and filtered', async () => {
  const all = await read<QuestionResults>(methodist, '/questions')
  expect(all).toEqual({
    total: 2,
    questions: [
      {
        questionId: questionIds[0],
        prompt: 'First',
        moduleTitle: 'One',
        // Eldor saw the old version. Of the other three, one is right and one was skipped.
        asked: 3,
        correctPercent: 33,
        skippedPercent: 33,
      },
      {
        questionId: questionIds[1],
        prompt: 'Second',
        moduleTitle: 'One',
        asked: 4,
        correctPercent: 100,
        skippedPercent: 0,
      },
    ],
  })
  const prompts = async (query: string) =>
    (await read<QuestionResults>(admin, `/questions?${query}`)).questions.map((row) => row.prompt)
  expect(await prompts('direction=desc')).toEqual(['Second', 'First'])
  expect(await prompts('sort=skipped')).toEqual(['Second', 'First'])
  expect(await prompts('sort=asked')).toEqual(['First', 'Second'])
  expect(await prompts('limit=1&offset=1')).toEqual(['Second'])
  expect(await prompts(`moduleId=${moduleIds[1]}`)).toEqual([])
})

test('students see nothing and a methodist does not see sales', async () => {
  const student = await createTestUser(db, 'student')
  for (const address of ['/overview', '/questions', '/sales']) {
    expect((await request(`${path}${address}`)).status).toBe(401)
    expect((await request(`${path}${address}`, { user: student })).status).toBe(403)
  }
  expect((await request(`${path}/sales`, { user: methodist })).status).toBe(403)
  expect((await request(`${path}/overview?days=5`, { user: admin })).status).toBe(400)
})
