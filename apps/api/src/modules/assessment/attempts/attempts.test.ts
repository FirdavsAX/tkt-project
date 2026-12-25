import type {
  Attempt,
  AttemptList,
  AttemptSummary,
  ClosedAttempt,
  StudentAssessment,
} from '@exam-prep/contracts/assessment-attempts'
import { attemptSchema } from '@exam-prep/contracts/assessment-attempts'
import type { Assessment } from '@exam-prep/contracts/assessment-authoring'
import type { QuestionDetail, QuestionSet } from '@exam-prep/contracts/question-bank'
import { eq, sql } from 'drizzle-orm'
import { beforeAll, beforeEach, expect, test } from 'vitest'
import type { CurrentUser } from '../../../core/services'
import { createTestApp, createTestUser } from '../../../core/testing'
import { schema } from '../../../db'
import { seed } from '../../../db/seed/seed'
import { createTestDatabase, type TestDatabase } from '../../../db/testing'

const unknownId = '00000000-0000-4000-8000-000000000001'

let db: TestDatabase
let request: ReturnType<typeof createTestApp>['request']
let methodist: CurrentUser
let student: CurrentUser
let moduleId: string
let topicIds: string[]
let questionIds: string[]
const openModules = new Map<string, string>()

async function send(
  user: CurrentUser,
  method: string,
  path: string,
  json?: unknown,
  key: string = crypto.randomUUID(),
) {
  const response = await request(`/v1${path}`, {
    method,
    user,
    json,
    headers: { 'idempotency-key': key },
  })
  return {
    status: response.status,
    body: response.status === 204 ? undefined : await response.json(),
  }
}

async function call<T>(
  user: CurrentUser,
  method: string,
  path: string,
  json?: unknown,
  status = 200,
): Promise<T> {
  const response = await send(user, method, path, json)
  expect(response).toMatchObject({ status })
  return response.body as T
}

const options = [
  { key: 'A', text: 'run' },
  { key: 'B', text: 'table' },
]
const own = (prompt: string, topicId: string) => ({
  prompt,
  correctOptionKey: 'B',
  explanation: `Why ${prompt}`,
  topicId,
  difficulty: 'easy' as const,
  isOriginal: true,
  sourceId: null,
})
const studio = '/assessment/studio/assessments'
const tests = '/assessment/assessments'
const attemptsPath = '/assessment/attempts'

async function publishTest(kind: 'practice' | 'mock', changes = {}) {
  const content = {
    title: 'Test',
    description: null,
    questionCount: questionIds.length,
    timeLimitMinutes: kind === 'mock' ? 30 : null,
    passScore: 2,
    passPercent: null,
    attemptLimit: null,
    attemptWindowHours: null,
    questionIds,
    blueprint: [],
    ...changes,
  }
  const input = { moduleId, kind, lessonId: null, content }
  const { id } = await call<Assessment>(methodist, 'POST', studio, input, 201)
  const { published } = await call<{ published: boolean }>(
    methodist,
    'POST',
    `${studio}/${id}/publish`,
  )
  expect(published).toBe(true)
  return id
}

const start = (assessmentId: string, status = 200) =>
  call<Attempt>(student, 'POST', `${tests}/${assessmentId}/attempts`, undefined, status)
const read = (attemptId: string) => call<Attempt>(student, 'GET', `${attemptsPath}/${attemptId}`)
const submit = (attemptId: string) =>
  call<AttemptSummary>(student, 'POST', `${attemptsPath}/${attemptId}/submit`)
const readTest = (id: string) => call<StudentAssessment>(student, 'GET', `${tests}/${id}`)
const save = (attempt: Attempt, keys: string[], status = 204) =>
  call(
    student,
    'PUT',
    `${attemptsPath}/${attempt.id}/answers`,
    {
      answers: keys.map((optionKey, index) => ({
        attemptQuestionId: attempt.questions[index]?.id,
        optionKey,
      })),
    },
    status,
  )
/** Moves the whole attempt into the past. */
const rewind = (attemptId: string, minutes: number) =>
  db
    .update(schema.attempts)
    .set({
      startedAt: sql`started_at - make_interval(mins => ${minutes})`,
      deadlineAt: sql`deadline_at - make_interval(mins => ${minutes})`,
    })
    .where(eq(schema.attempts.id, attemptId))
const closed = (attempt: Attempt) => {
  if (attempt.status === 'in_progress') throw new Error('The attempt is open')
  return attempt satisfies ClosedAttempt
}
const refusal = (code: string) => ({ error: { code } })

beforeAll(async () => {
  db = await createTestDatabase()
  await seed(db)
  request = createTestApp({
    db,
    services: {
      access: {
        openModuleIds: async (_, userId) => new Set(openModules.get(userId)?.split(' ')),
      },
    },
  }).request
  methodist = await createTestUser(db, 'methodist')
  const [module] = await db.select().from(schema.modules).orderBy(schema.modules.position)
  moduleId = module?.id ?? ''
  const topics = await db
    .insert(schema.topics)
    .values([
      { moduleId, title: 'Grammar', position: 0 },
      { moduleId, title: 'Lexis', position: 1 },
    ])
    .returning()
  topicIds = topics.map(({ id }) => id)
  const [grammar = '', lexis = ''] = topicIds
  const single = await call<QuestionDetail>(
    methodist,
    'POST',
    '/question-bank/questions',
    { moduleId, ...own('Single', grammar), instruction: null, options },
    201,
  )
  const set = await call<QuestionSet>(
    methodist,
    'POST',
    '/question-bank/sets',
    {
      moduleId,
      instruction: 'Match',
      options,
      questions: [own('First', lexis), own('Second', lexis)],
    },
    201,
  )
  questionIds = [single.id, ...set.questions.map(({ id }) => id)]
  await call(methodist, 'POST', '/question-bank/questions/publish', { questionIds })
}, 30_000)

beforeEach(async () => {
  student = await createTestUser(db, 'student')
  openModules.set(student.id, moduleId)
})

test('guests are refused everywhere', async () => {
  for (const [method, path] of [
    ['GET', tests],
    ['GET', `${tests}/${unknownId}`],
    ['POST', `${tests}/${unknownId}/attempts`],
    ['GET', attemptsPath],
    ['GET', `${attemptsPath}/${unknownId}`],
    ['PUT', `${attemptsPath}/${unknownId}/answers`],
    ['POST', `${attemptsPath}/${unknownId}/submit`],
  ] as const) {
    expect([path, (await request(`/v1${path}`, { method })).status]).toEqual([path, 401])
  }
})

test("another student's attempt is not found", async () => {
  const attempt = await start(await publishTest('practice'))
  const other = await createTestUser(db, 'student')
  openModules.set(other.id, moduleId)
  const path = `${attemptsPath}/${attempt.id}`
  const answers = [{ attemptQuestionId: attempt.questions[0]?.id, optionKey: 'B' }]
  await call(other, 'GET', path, undefined, 404)
  await call(other, 'PUT', `${path}/answers`, { answers }, 404)
  await call(other, 'POST', `${path}/submit`, undefined, 404)
  expect(await call(other, 'GET', attemptsPath)).toEqual({ attempts: [], total: 0 })
  expect((await read(attempt.id)).status).toBe('in_progress')
})

test('a closed module shows its tests and old scores, but no questions', async () => {
  const id = await publishTest('practice')
  const attempt = await start(id)
  openModules.delete(student.id)
  expect(await readTest(id)).toMatchObject({ hasAccess: false, title: 'Test' })
  expect(await start(id, 403)).toMatchObject(refusal('access_required'))
  await call(student, 'GET', `${attemptsPath}/${attempt.id}`, undefined, 403)
  await submit(attempt.id)
  await call(student, 'GET', `${attemptsPath}/${attempt.id}`, undefined, 403)
  const history = await call<AttemptList>(student, 'GET', `${attemptsPath}?moduleId=${moduleId}`)
  expect(history.attempts[0]?.result).toEqual({ score: 0, maxScore: 3, passed: false })
})

test('only published tests are listed and started', async () => {
  const id = await publishTest('practice')
  const listed = () =>
    call<{ assessments: StudentAssessment[] }>(student, 'GET', `${tests}?moduleId=${moduleId}`)
  expect((await listed()).assessments.map((item) => item.id)).toContain(id)
  const attempt = await start(id)
  await call(methodist, 'POST', `${studio}/${id}/archive`, undefined, 204)
  expect((await listed()).assessments.map((item) => item.id)).not.toContain(id)
  // The open attempt may be finished, but no other starts.
  expect((await start(id)).id).toBe(attempt.id)
  await submit(attempt.id)
  await start(id, 404)
  await start(unknownId, 404)
})

test('answers are saved, continued and graded, and stay hidden until the attempt closes', async () => {
  const id = await publishTest('mock')
  const attempt = await start(id)
  expect(attemptSchema.parse(attempt)).toEqual(attempt)
  expect(attempt.questions.map(({ questionId }) => questionId)).toEqual(questionIds)
  expect(attempt.questions.map(({ prompt }) => prompt)).toEqual(['Single', 'First', 'Second'])
  const versions = await db.select().from(schema.questionVersions)
  for (const { questionId, questionVersionId } of attempt.questions) {
    expect(versions.find(({ id }) => id === questionVersionId)?.questionId).toBe(questionId)
  }
  const minutes = Date.parse(attempt.deadlineAt ?? '') - Date.parse(attempt.startedAt)
  expect(minutes).toBe(30 * 60_000)

  await save(attempt, ['A', 'B'])
  await save(attempt, ['B'])
  const resumed = await start(id)
  expect(resumed.id).toBe(attempt.id)
  expect(resumed.questions.map((question) => question.selectedOptionKey)).toEqual(['B', 'B', null])
  for (const shown of [attempt, resumed, await read(attempt.id)]) {
    expect(JSON.stringify(shown)).not.toMatch(/correctOptionKey|explanation|isCorrect|Why/)
  }

  const summary = await submit(attempt.id)
  expect(summary).toMatchObject({
    status: 'submitted',
    result: { score: 2, maxScore: 3, passed: true },
  })
  expect(await submit(attempt.id)).toEqual(summary)
  expect(await save(attempt, ['A'], 409)).toMatchObject(refusal('attempt_closed'))

  const result = closed(await read(attempt.id))
  expect(attemptSchema.parse(result)).toEqual(result)
  expect(result.topics).toEqual([
    { topicId: topicIds[0], title: 'Grammar', score: 1, maxScore: 1 },
    { topicId: topicIds[1], title: 'Lexis', score: 1, maxScore: 2 },
  ])
  expect(result.questions.map(({ review }) => review)).toEqual([
    { isCorrect: true, correctOptionKey: 'B', explanation: 'Why Single' },
    { isCorrect: true, correctOptionKey: 'B', explanation: 'Why First' },
    { isCorrect: false, correctOptionKey: 'B', explanation: 'Why Second' },
  ])
  const events = await db
    .select({ name: schema.analyticsEvents.name })
    .from(schema.analyticsEvents)
    .where(eq(schema.analyticsEvents.userId, student.id))
  expect(events.map(({ name }) => name)).toEqual(['attempt_started', 'attempt_submitted'])
})

test('a wrong question or option saves nothing', async () => {
  const attempt = await start(await publishTest('practice'))
  expect(await save(attempt, ['B', 'Z'], 422)).toMatchObject(refusal('option_not_found'))
  const other = await start(await publishTest('practice'))
  const answers = [attempt, other].map(({ questions }) => ({
    attemptQuestionId: questions[0]?.id,
    optionKey: 'B',
  }))
  const path = `${attemptsPath}/${attempt.id}/answers`
  expect(await call(student, 'PUT', path, { answers }, 422)).toMatchObject(
    refusal('question_not_in_attempt'),
  )
  const { questions } = await read(attempt.id)
  expect(questions.map((question) => question.selectedOptionKey)).toEqual([null, null, null])
})

test('after the deadline answers are refused and the saved ones are graded', async () => {
  const id = await publishTest('mock')
  const attempt = await start(id)
  await save(attempt, ['B'])
  await rewind(attempt.id, 31)
  expect(await readTest(id)).toMatchObject({ activeAttemptId: null })
  expect(await save(attempt, ['A', 'B', 'B'], 409)).toMatchObject(refusal('attempt_closed'))
  // The refused request closed it for good.
  const [row] = await db.select().from(schema.attempts).where(eq(schema.attempts.id, attempt.id))
  expect(row?.status).toBe('expired')
  expect(row?.closedAt).toEqual(row?.deadlineAt)
  expect(await submit(attempt.id)).toMatchObject({
    status: 'expired',
    result: { score: 1, maxScore: 3, passed: false },
  })
})

test('an overdue attempt closes when anyone opens it, the history or a new attempt', async () => {
  const id = await publishTest('mock')
  const first = await start(id)
  await rewind(first.id, 31)
  expect((await read(first.id)).status).toBe('expired')
  const second = await start(id)
  await rewind(second.id, 31)
  const history = await call<AttemptList>(student, 'GET', `${attemptsPath}?assessmentId=${id}`)
  expect(history).toMatchObject({ total: 2, attempts: [{ status: 'expired' }, {}] })
  const third = await start(id)
  await rewind(third.id, 31)
  const fourth = await start(id)
  expect(new Set([first.id, second.id, third.id, fourth.id]).size).toBe(4)
  expect((await submit(third.id)).status).toBe('expired')
})

test('a repeated start gives the same attempt, even after it was submitted', async () => {
  const id = await publishTest('practice')
  const path = `${tests}/${id}/attempts`
  const [first, again] = await Promise.all([
    send(student, 'POST', path, undefined, 'one'),
    send(student, 'POST', path, undefined, 'two'),
  ])
  const attemptId = (first.body as Attempt).id
  expect((again.body as Attempt).id).toBe(attemptId)
  await submit(attemptId)
  const late = await send(student, 'POST', path, undefined, 'one')
  expect(late.body).toMatchObject({ id: attemptId, status: 'submitted' })
  expect((await start(id)).id).not.toBe(attemptId)
  const keyless = await request(`/v1${path}`, { method: 'POST', user: student })
  expect(keyless.status).toBe(400)
})

test('the limit counts from the start of earlier attempts', async () => {
  const id = await publishTest('mock', { attemptLimit: 1, attemptWindowHours: 24 })
  const attempt = await start(id)
  await submit(attempt.id)
  expect(await start(id, 409)).toMatchObject(refusal('attempt_limit_reached'))
  const next = Date.parse(attempt.startedAt) + 24 * 3_600_000
  expect((await readTest(id)).nextAttemptAt).toBe(new Date(next).toISOString())

  // Closed attempts cannot be moved into the past, so another student has an old one.
  student = await createTestUser(db, 'student')
  openModules.set(student.id, moduleId)
  const old = await start(id)
  await rewind(old.id, 24 * 60 + 1)
  expect((await readTest(id)).nextAttemptAt).toBeNull()
  expect((await start(id)).id).not.toBe(old.id)
})

test('editing a question changes neither the open attempt nor the old result', async () => {
  const id = await publishTest('practice')
  const [questionId = ''] = questionIds
  const attempt = await start(id)
  await save(attempt, ['B'])
  const path = `/question-bank/questions/${questionId}`
  const edit = { ...own('Single', topicIds[0] ?? ''), instruction: null, options }
  const publishEdit = async (changes: object) => {
    await call(methodist, 'PUT', path, { ...edit, ...changes })
    await call(methodist, 'POST', '/question-bank/questions/publish', { questionIds: [questionId] })
  }
  await publishEdit({ prompt: 'Changed', correctOptionKey: 'A' })
  expect(await submit(attempt.id)).toMatchObject({ result: { score: 1 } })
  const result = closed(await read(attempt.id))
  expect(result.questions[0]).toMatchObject({
    prompt: 'Single',
    review: { isCorrect: true, correctOptionKey: 'B' },
  })
  expect((await start(id)).questions[0]?.prompt).toBe('Changed')
  await publishEdit({})
})

test('an old result does not give away the answers of an open attempt', async () => {
  const practice = await start(await publishTest('practice'))
  await save(practice, ['B'])
  await submit(practice.id)
  const mock = await start(await publishTest('mock'))
  const reviews = async () =>
    closed(await read(practice.id)).questions.map(({ review }) => review?.correctOptionKey)
  expect(await reviews()).toEqual([undefined, undefined, undefined])
  await submit(mock.id)
  expect(await reviews()).toEqual(['B', 'B', 'B'])
})
