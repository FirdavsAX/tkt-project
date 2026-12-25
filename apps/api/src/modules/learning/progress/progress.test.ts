import type { Attempt } from '@exam-prep/contracts/assessment-attempts'
import type { Achievements } from '@exam-prep/contracts/learning-achievements'
import type {
  LessonProgress,
  MistakeList,
  NextSteps,
  Progress,
} from '@exam-prep/contracts/learning-progress'
import type { QuestionDetail } from '@exam-prep/contracts/question-bank'
import { eq, sql } from 'drizzle-orm'
import { beforeAll, beforeEach, expect, test } from 'vitest'
import type { CurrentUser } from '../../../core/services'
import { createTestApp, createTestUser } from '../../../core/testing'
import { schema } from '../../../db'
import { seed } from '../../../db/seed/seed'
import { createTestDatabase, type TestDatabase } from '../../../db/testing'

const unknownId = '00000000-0000-4000-8000-000000000001'
const videoKey = 'abcdefghijk'

let db: TestDatabase
let request: ReturnType<typeof createTestApp>['request']
let methodist: CurrentUser
let student: CurrentUser
let moduleId: string
let otherModuleId: string
let topicId: string
let lessonIds: string[]
let first: string
let second: string
let questionIds: string[]
let testId: string
let open: Set<string>

async function call<T>(
  user: CurrentUser | undefined,
  method: string,
  path: string,
  json?: unknown,
  status = 200,
): Promise<T> {
  const response = await request(`/v1${path}`, {
    method,
    ...(user && { user }),
    json,
    headers: { 'idempotency-key': crypto.randomUUID() },
  })
  const body = response.status === 204 ? undefined : await response.json()
  expect({ path, status: response.status, body }).toMatchObject({ status })
  return body as T
}
const refusal = (code: string) => ({ error: { code, message: expect.any(String) } })

async function newLesson(title: string, video: string | null) {
  const { id } = await call<{ id: string }>(
    methodist,
    'POST',
    `/catalog/studio/modules/${moduleId}/lessons`,
    { title, masteryPercent: 60 },
    201,
  )
  await publishLesson(id, title, video)
  return id
}
async function publishLesson(id: string, title: string, video: string | null) {
  const draft = {
    title,
    topicId: null,
    video: video && { provider: 'youtube', key: video },
    explanation: null,
    glossary: [],
    resourceIds: [],
  }
  await call(methodist, 'PUT', `/catalog/studio/lessons/${id}/draft`, draft, 204)
  await call(methodist, 'POST', `/catalog/studio/lessons/${id}/publish`, undefined, 204)
}

async function newTest(lessonId: string | null, changes = {}) {
  const content = {
    title: 'Test',
    description: null,
    questionCount: questionIds.length,
    timeLimitMinutes: null,
    passScore: null,
    passPercent: null,
    attemptLimit: null,
    attemptWindowHours: null,
    questionIds,
    blueprint: [],
    ...changes,
  }
  const studio = '/assessment/studio/assessments'
  const input = { moduleId, kind: 'practice', lessonId, content }
  const { id } = await call<{ id: string }>(methodist, 'POST', studio, input, 201)
  expect(await call(methodist, 'POST', `${studio}/${id}/publish`)).toMatchObject({
    published: true,
  })
  return id
}

const start = (assessmentId = testId) =>
  call<Attempt>(student, 'POST', `/assessment/assessments/${assessmentId}/attempts`)
/** `B` is right. A dash leaves the question without an answer. */
async function answer(attempt: Attempt, keys: string) {
  const answers = [...keys].flatMap((optionKey, index) =>
    optionKey === '-' ? [] : [{ attemptQuestionId: attempt.questions[index]?.id, optionKey }],
  )
  await call(student, 'PUT', `/assessment/attempts/${attempt.id}/answers`, { answers }, 204)
}
async function take(keys: string, assessmentId = testId) {
  const attempt = await start(assessmentId)
  await answer(attempt, keys)
  await call(student, 'POST', `/assessment/attempts/${attempt.id}/submit`)
  return attempt.id
}

const openLesson = (id: string) =>
  call<LessonProgress>(student, 'POST', `/learning/lessons/${id}/open`)
const complete = (id: string) =>
  call<LessonProgress>(student, 'POST', `/learning/lessons/${id}/complete`)
const savePosition = (id: string, key: string, seconds: number, status = 204) =>
  call(student, 'PUT', `/learning/lessons/${id}/video-position`, { videoKey: key, seconds }, status)
const readModule = async () => {
  const path = `/learning/progress?moduleId=${moduleId}`
  const [module] = (await call<Progress>(student, 'GET', path)).modules
  if (!module) throw new Error('The module is missing')
  return module
}
const steps = async () => (await call<NextSteps>(student, 'GET', '/learning/next-steps')).steps
const mistakes = (query = '') => call<MistakeList>(student, 'GET', `/learning/mistakes${query}`)

beforeAll(async () => {
  db = await createTestDatabase()
  await seed(db)
  request = createTestApp({
    db,
    services: {
      access: { openModuleIds: async (_, userId) => (userId === student.id ? open : new Set()) },
    },
  }).request
  methodist = await createTestUser(db, 'methodist')
  const modules = await db.select().from(schema.modules).orderBy(schema.modules.position)
  moduleId = modules[0]?.id ?? ''
  otherModuleId = modules[1]?.id ?? ''
  topicId = (
    await call<{ id: string }>(
      methodist,
      'POST',
      `/catalog/studio/modules/${moduleId}/topics`,
      { title: 'Topic' },
      201,
    )
  ).id
  questionIds = []
  for (const prompt of ['One', 'Two', 'Three']) {
    const question = {
      moduleId,
      prompt,
      instruction: null,
      options: [
        { key: 'A', text: 'run' },
        { key: 'B', text: 'table' },
      ],
      correctOptionKey: 'B',
      explanation: `Why ${prompt}`,
      topicId,
      difficulty: 'easy',
      isOriginal: true,
      sourceId: null,
    }
    const path = '/question-bank/questions'
    questionIds.push((await call<QuestionDetail>(methodist, 'POST', path, question, 201)).id)
  }
  await call(methodist, 'POST', '/question-bank/questions/publish', { questionIds })
  lessonIds = []
  for (const title of ['First', 'Second', 'Third']) {
    lessonIds.push(await newLesson(title, title === 'Third' ? null : videoKey))
  }
  ;[first = '', second = ''] = lessonIds
  testId = await newTest(first)
}, 30_000)

beforeEach(async () => {
  student = await createTestUser(db, 'student')
  open = new Set([moduleId])
})

test('guests are refused everywhere', async () => {
  for (const [method, path, json] of [
    ['GET', '/progress'],
    ['GET', '/next-steps'],
    ['GET', '/mistakes'],
    ['POST', `/lessons/${first}/open`],
    ['POST', `/lessons/${first}/complete`],
    ['PUT', `/lessons/${first}/video-position`, { videoKey, seconds: 1 }],
  ] as const) {
    await call(undefined, method, `/learning${path}`, json, 401)
  }
})

test('unknown and unpublished lessons and modules are not found', async () => {
  const { id: draft } = await call<{ id: string }>(
    methodist,
    'POST',
    `/catalog/studio/modules/${moduleId}/lessons`,
    { title: 'Draft', masteryPercent: 60 },
    201,
  )
  for (const id of [unknownId, draft]) {
    await call(student, 'POST', `/learning/lessons/${id}/open`, undefined, 404)
    await call(student, 'POST', `/learning/lessons/${id}/complete`, undefined, 404)
    await savePosition(id, videoKey, 1, 404)
  }
  await call(student, 'GET', `/learning/progress?moduleId=${unknownId}`, undefined, 404)
  expect((await readModule()).lessonCount).toBe(3)
})

test('completion and mastery are counted apart', async () => {
  expect(await readModule()).toMatchObject({
    lessonCount: 3,
    completedCount: 0,
    testedCount: 1,
    masteredCount: 0,
  })
  // Finished with a weak score.
  await take('BAA')
  const finished = await complete(first)
  expect(finished).toMatchObject({
    completedAt: expect.any(String),
    mastery: { bestPercent: 33, masteryPercent: 60, isMastered: false },
  })
  expect(await readModule()).toMatchObject({ completedCount: 1, masteredCount: 0 })
  // The best attempt counts, not the last one.
  await take('BBA')
  await take('AAA')
  const module = await readModule()
  expect(module).toMatchObject({ completedCount: 1, masteredCount: 1 })
  expect(module.lessons.map(({ mastery }) => mastery?.bestPercent)).toEqual([
    66,
    undefined,
    undefined,
  ])
})

test('a test alone does not finish a lesson, and finishing twice changes nothing', async () => {
  await take('BBB')
  expect(await readModule()).toMatchObject({ completedCount: 0, masteredCount: 1 })
  const { completedAt, startedAt } = await complete(second)
  expect(startedAt).not.toBeNull()
  expect((await complete(second)).completedAt).toBe(completedAt)
  expect((await openLesson(second)).completedAt).toBe(completedAt)
  const events = await db
    .select()
    .from(schema.analyticsEvents)
    .where(eq(schema.analyticsEvents.userId, student.id))
  expect(events.filter(({ name }) => name === 'lesson_completed')).toHaveLength(1)
})

test('a new mastery level applies at once and keeps the attempts', async () => {
  await take('BBA')
  const level = (masteryPercent: number) =>
    db.update(schema.lessons).set({ masteryPercent }).where(eq(schema.lessons.id, first))
  await level(67)
  expect(await readModule()).toMatchObject({ masteredCount: 0 })
  await level(66)
  expect(await readModule()).toMatchObject({ masteredCount: 1 })
  await level(60)
  expect(await db.$count(schema.attempts, eq(schema.attempts.userId, student.id))).toBe(1)
})

test('the video goes on where it stopped until it is replaced', async () => {
  const id = await newLesson('Video', videoKey)
  expect((await openLesson(id)).videoSeconds).toBeNull()
  await savePosition(id, videoKey, 90)
  await savePosition(id, videoKey, 45)
  expect((await openLesson(id)).videoSeconds).toBe(45)
  await savePosition(id, videoKey, -1, 400)

  await publishLesson(id, 'Video', 'kjihgfedcba')
  expect(await savePosition(id, videoKey, 60, 409)).toEqual(refusal('video_changed'))
  expect((await openLesson(id)).videoSeconds).toBeNull()
  await call(methodist, 'POST', `/catalog/studio/lessons/${id}/archive`, undefined, 204)
})

test('lessons need no access, order or score', async () => {
  open = new Set()
  await openLesson(second)
  await savePosition(second, videoKey, 10)
  await complete(lessonIds[2] ?? '')
  expect(await readModule()).toMatchObject({ completedCount: 1 })
  expect((await steps()).map(({ type }) => type)).toEqual(['continue_lesson', 'start_lesson'])
})

test('progress lists every module and only the own work', async () => {
  await complete(first)
  const stranger = await createTestUser(db, 'student')
  const { modules } = await call<Progress>(stranger, 'GET', '/learning/progress')
  expect(modules.map((module) => module.moduleId)).toEqual(
    expect.arrayContaining([moduleId, otherModuleId]),
  )
  expect(modules.every((module) => module.completedCount === 0)).toBe(true)
})

test('the next step follows the rule', async () => {
  expect(await steps()).toEqual([
    { type: 'start_lesson', lessonId: first, moduleId, title: 'First' },
  ])
  await openLesson(first)
  await take('BAA')
  expect(await steps()).toEqual([
    { type: 'continue_lesson', lessonId: first, moduleId, title: 'First' },
    {
      type: 'retake_test',
      assessmentId: testId,
      lessonId: first,
      moduleId,
      title: 'Test',
      bestPercent: 33,
      masteryPercent: 60,
    },
    { type: 'start_lesson', lessonId: second, moduleId, title: 'Second' },
  ])
  await complete(first)
  expect((await steps())[0]).toMatchObject({ type: 'retake_test' })
  // Without access the test cannot be started, so it is not advised.
  open = new Set()
  expect((await steps())[0]).toMatchObject({ type: 'start_lesson', lessonId: second })
  open = new Set([moduleId])

  const [deck] = await db
    .insert(schema.decks)
    .values({ moduleId, title: 'Deck', status: 'published' })
    .returning()
  const [card] = await db
    .insert(schema.cards)
    .values({ deckId: deck?.id ?? '', front: 'Front', back: 'Back', position: 0 })
    .returning()
  await db.insert(schema.cardSchedules).values({
    userId: student.id,
    cardId: card?.id ?? '',
    easeMilli: 2500,
    intervalDays: 1,
    repetitions: 1,
    dueAt: new Date(0),
    lastReviewedAt: new Date(0),
  })
  await take('BBB')
  expect((await steps()).map(({ type }) => type)).toEqual(['review_cards', 'start_lesson'])
})

test('a test whose attempts are used up is not advised', async () => {
  const id = await newTest(second, { attemptLimit: 1, attemptWindowHours: 24 })
  await take('AAA', id)
  expect((await steps()).map(({ type }) => type)).not.toContain('retake_test')
  await db.update(schema.assessments).set({ lessonId: null }).where(eq(schema.assessments.id, id))
})

test('mistakes stay until a later right answer', async () => {
  await take('AAB')
  const attemptId = await take('AB-')
  const list = await mistakes()
  expect(list).toMatchObject({
    total: 1,
    mistakes: [
      {
        questionId: questionIds[0],
        attemptId,
        prompt: 'One',
        selectedOptionKey: 'A',
        correctOptionKey: 'B',
        explanation: 'Why One',
        wrongCount: 2,
      },
    ],
  })
  await take('BA-')
  expect((await mistakes()).mistakes.map(({ prompt }) => prompt)).toEqual(['Two'])
  // An unanswered question neither adds a mistake nor removes one.
  await take('B--')
  expect((await mistakes()).total).toBe(1)
})

test('mistakes can be read in pages and by module', async () => {
  await take('AAA')
  const page = await mistakes('?limit=2&offset=2')
  expect([page.total, page.mistakes.length]).toEqual([3, 1])
  expect((await mistakes(`?moduleId=${moduleId}`)).total).toBe(3)
  expect((await mistakes(`?moduleId=${otherModuleId}`)).total).toBe(0)
})

test('mistakes are paid content and belong to one student', async () => {
  await take('AAA')
  open = new Set()
  expect(await mistakes()).toEqual({ total: 0, mistakes: [] })
  const owner = student
  student = await createTestUser(db, 'student')
  open = new Set([moduleId])
  expect((await mistakes()).total).toBe(0)
  student = owner
  expect((await mistakes()).total).toBe(3)
})

test('a question in an open attempt is held back from the mistakes', async () => {
  await take('AAA')
  const attempt = await start()
  expect(await mistakes()).toEqual({ total: 0, mistakes: [] })
  await call(student, 'POST', `/assessment/attempts/${attempt.id}/submit`)
  expect((await mistakes()).total).toBe(3)
})

test('an attempt whose time is over counts without being opened', async () => {
  const id = await newTest(second, { timeLimitMinutes: 10 })
  await answer(await start(id), 'BBA')
  const past = sql`now() - interval '1 hour'`
  await db
    .update(schema.attempts)
    .set({ startedAt: past, deadlineAt: sql`now() - interval '50 minutes'` })
    .where(eq(schema.attempts.userId, student.id))
  expect(await readModule()).toMatchObject({ masteredCount: 1 })
  expect((await mistakes()).total).toBe(1)
})

test('a finished lesson and a submitted test count for the day and earn badges', async () => {
  const read = () => call<Achievements>(student, 'GET', '/learning/achievements')
  const earned = async () =>
    (await read()).badges.filter(({ earnedAt }) => earnedAt).map(({ code }) => code)

  // Opening a lesson or starting a test is not enough.
  await openLesson(first)
  const attempt = await start()
  expect((await read()).streak.current).toBe(0)
  expect(await earned()).toEqual([])

  await answer(attempt, 'B'.repeat(questionIds.length))
  await call(student, 'POST', `/assessment/attempts/${attempt.id}/submit`)
  expect((await read()).streak.current).toBe(1)
  expect(await earned()).toEqual(['first_test', 'first_mastery'])

  for (const { lessonId } of (await readModule()).lessons) await complete(lessonId)
  expect((await read()).streak).toMatchObject({ current: 1, best: 1 })
  expect(await earned()).toEqual([
    'first_lesson',
    'first_test',
    'first_mastery',
    'module_completed',
  ])
})
