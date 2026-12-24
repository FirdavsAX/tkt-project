import type {
  Assessment,
  AssessmentCheck,
  AssessmentContent,
  AssessmentDefaults,
  AssessmentList,
  AssessmentPreview,
  PublishAssessmentResult,
} from '@exam-prep/contracts/assessment-authoring'
import type { QuestionDetail, QuestionSet } from '@exam-prep/contracts/question-bank'
import { eq } from 'drizzle-orm'
import { beforeAll, beforeEach, expect, test } from 'vitest'
import type { CurrentUser } from '../../../core/services'
import { createTestApp, createTestUser } from '../../../core/testing'
import { schema } from '../../../db'
import { seed } from '../../../db/seed/seed'
import { createTestDatabase, type TestDatabase } from '../../../db/testing'
import { drawForAttempt } from '.'

const unknownId = '00000000-0000-4000-8000-000000000001'

let db: TestDatabase
let request: ReturnType<typeof createTestApp>['request']
let methodist: CurrentUser
let student: CurrentUser
let moduleId: string
let otherModuleId: string
let topicId: string
let otherTopicId: string
let singles: string[]
let otherQuestionId: string
let set: string[]

async function call<T>(method: string, path: string, json?: unknown, status = 200): Promise<T> {
  const response = await request(`/v1${path}`, {
    method,
    user: methodist,
    json,
    headers: { 'idempotency-key': crypto.randomUUID() },
  })
  const body = response.status === 204 ? undefined : await response.json()
  expect({ status: response.status, body }).toMatchObject({ status })
  return body as T
}

const options = [
  { key: 'A', text: 'run' },
  { key: 'B', text: 'table' },
]
const own = (prompt: string) => ({
  prompt,
  correctOptionKey: 'B',
  explanation: 'It names a thing.',
  topicId,
  difficulty: 'easy' as const,
  isOriginal: true,
  sourceId: null,
})
const newQuestion = async (prompt: string, changes = {}) => {
  const input = { moduleId, ...own(prompt), instruction: null, options, ...changes }
  return (await call<QuestionDetail>('POST', '/question-bank/questions', input, 201)).id
}
const newSet = async (size: number) => {
  const questions = Array.from({ length: size }, (_, index) => own(`Match ${index}`))
  const input = { moduleId, instruction: 'Match the words', options, questions }
  const created = await call<QuestionSet>('POST', '/question-bank/sets', input, 201)
  return created.questions.map(({ id }) => id)
}
const bank = (action: 'publish' | 'archive' | 'restore', questionIds: string[]) =>
  call('POST', `/question-bank/questions/${action}`, { questionIds })

const studio = '/assessment/studio/assessments'
const content = (changes: Partial<AssessmentContent> = {}): AssessmentContent => ({
  title: 'Test',
  description: null,
  questionCount: 3,
  timeLimitMinutes: null,
  passScore: null,
  passPercent: 60,
  attemptLimit: null,
  attemptWindowHours: null,
  questionIds: singles.slice(0, 3),
  blueprint: [],
  ...changes,
})
const rule = (questionCount: number) => ({ topicId, difficulty: 'easy' as const, questionCount })
const create = (kind: 'practice' | 'mock', changes = {}, status = 201, lessonId?: string) =>
  call<Assessment>(
    'POST',
    studio,
    { moduleId, kind, lessonId: lessonId ?? null, content: content(changes) },
    status,
  )
const save = (id: string, changes = {}, status = 200) =>
  call<Assessment>('PUT', `${studio}/${id}/draft`, content(changes), status)
const publish = (id: string, status = 200) =>
  call<PublishAssessmentResult>('POST', `${studio}/${id}/publish`, undefined, status)
const read = (id: string) => call<Assessment>('GET', `${studio}/${id}`)
const refusal = (code: string) => ({ error: { code } })

beforeAll(async () => {
  db = await createTestDatabase()
  await seed(db)
  request = createTestApp({ db }).request
  methodist = await createTestUser(db, 'methodist')
  student = await createTestUser(db, 'student')
  const modules = await db.select().from(schema.modules).orderBy(schema.modules.position)
  moduleId = modules[0]?.id ?? ''
  otherModuleId = modules[1]?.id ?? ''
  const topics = await db
    .insert(schema.topics)
    .values([
      { moduleId, title: 'Grammar' },
      { moduleId: otherModuleId, title: 'Planning' },
    ])
    .returning()
  topicId = topics[0]?.id ?? ''
  otherTopicId = topics[1]?.id ?? ''
  singles = []
  for (let index = 0; index < 5; index++) singles.push(await newQuestion(`Question ${index}`))
  set = await newSet(3)
  otherQuestionId = await newQuestion('Elsewhere', {
    moduleId: otherModuleId,
    topicId: otherTopicId,
  })
  await bank('publish', [...singles, ...set, otherQuestionId])
}, 30_000)

beforeEach(async () => {
  await db.delete(schema.appSettings)
})

test('students and guests are refused everywhere', async () => {
  const endpoints: [string, string][] = [
    ['GET', '/assessment/studio/assessment-defaults'],
    ['GET', studio],
    ['POST', studio],
    ['GET', `${studio}/${unknownId}`],
    ['PATCH', `${studio}/${unknownId}`],
    ['PUT', `${studio}/${unknownId}/draft`],
    ['GET', `${studio}/${unknownId}/check`],
    ['GET', `${studio}/${unknownId}/preview`],
    ['POST', `${studio}/${unknownId}/publish`],
    ['POST', `${studio}/${unknownId}/archive`],
  ]
  for (const [method, path] of endpoints) {
    const refused = await request(`/v1${path}`, { method, user: student })
    const guest = await request(`/v1${path}`, { method })
    expect([method, path, refused.status, guest.status]).toEqual([method, path, 403, 401])
  }
})

test('an unknown test is not found', async () => {
  for (const [method, path] of [
    ['GET', ''],
    ['GET', '/check'],
    ['GET', '/preview'],
    ['POST', '/publish'],
    ['POST', '/archive'],
  ] as const) {
    await call(method, `${studio}/${unknownId}${path}`, undefined, 404)
  }
  await save(unknownId, {}, 404)
  await call('PATCH', `${studio}/${unknownId}`, { lessonId: null }, 404)
})

test('a new test starts with the defaults, which a setting replaces', async () => {
  const path = '/assessment/studio/assessment-defaults'
  const initial = await call<AssessmentDefaults>('GET', path)
  expect(initial.mock.questionCount).toBeGreaterThan(0)
  const changed = { ...initial, mock: { ...initial.mock, questionCount: 12, passScore: 6 } }
  await db.insert(schema.appSettings).values({ key: 'assessment.defaults', value: changed })
  expect(await call('GET', path)).toEqual(changed)
  await db.update(schema.appSettings).set({ value: { mock: 'broken' } })
  expect(await call('GET', path)).toEqual(initial)
})

test('every setting is saved, and settings that contradict each other are refused', async () => {
  const settings = {
    title: 'Mock',
    description: 'All topics',
    questionCount: 3,
    timeLimitMinutes: 25,
    passScore: 2,
    passPercent: null,
    attemptLimit: 2,
    attemptWindowHours: 48,
  }
  const { id, draft } = await create('mock', settings)
  expect(draft).toMatchObject({ ...settings, versionNumber: 1 })
  expect(draft?.questions.map((question) => question.id)).toEqual(singles.slice(0, 3))

  await save(id, { passScore: 2 }, 400)
  await save(id, { passScore: 4, passPercent: null }, 400)
  await save(id, { attemptLimit: 1 }, 400)
  await save(id, { questionCount: 0 }, 400)
  await save(id, { questionIds: [singles[0], singles[0]] }, 400)
  await save(id, { blueprint: [rule(1), rule(2)] }, 400)
})

test('content of another module is refused', async () => {
  const foreignRule = { ...rule(3), topicId: otherTopicId }
  expect(await create('mock', { blueprint: [foreignRule] }, 422)).toMatchObject(
    refusal('topic_not_in_module'),
  )
  expect(await create('mock', { questionIds: [otherQuestionId] }, 422)).toMatchObject(
    refusal('question_not_in_module'),
  )
  expect(await create('practice', { blueprint: [rule(3)] }, 422)).toMatchObject(
    refusal('blueprint_not_allowed'),
  )
  expect(
    await call(
      'POST',
      studio,
      { moduleId: unknownId, kind: 'mock', lessonId: null, content: content() },
      422,
    ),
  ).toMatchObject(refusal('module_not_found'))
})

test('a test is attached to a lesson of its module', async () => {
  const lessons = await db
    .insert(schema.lessons)
    .values([
      { moduleId, masteryPercent: 50 },
      { moduleId: otherModuleId, masteryPercent: 50 },
    ])
    .returning()
  const [here, elsewhere] = lessons.map((lesson) => lesson.id)
  expect(await create('practice', {}, 422, elsewhere)).toMatchObject(
    refusal('lesson_not_in_module'),
  )
  const { id } = await create('practice', {}, 201, here)
  const listed = () =>
    call<AssessmentList>('GET', `${studio}?moduleId=${moduleId}&lessonId=${here}&kind=practice`)
  expect((await listed()).assessments).toMatchObject([
    { id, title: 'Test', questionCount: 3, hasDraft: true, status: 'draft' },
  ])
  await call('PATCH', `${studio}/${id}`, { lessonId: elsewhere }, 422)
  await call('PATCH', `${studio}/${id}`, { lessonId: null }, 204)
  expect((await listed()).assessments).toEqual([])
})

test('naming one question of a set takes the whole set in its place', async () => {
  const { draft } = await create('practice', {
    questionIds: [singles[1], set[2], singles[0], set[0]],
  })
  expect(draft?.questions.map(({ id }) => id)).toEqual([singles[1], ...set, singles[0]])
})

test('publishing keeps the old version and later edits open a new draft', async () => {
  const { id } = await create('practice')
  expect(await publish(id)).toMatchObject({ published: true, problems: [], warnings: [] })
  const first = await read(id)
  expect(first).toMatchObject({ status: 'published', draft: null })
  expect(await publish(id, 409)).toMatchObject(refusal('nothing_to_publish'))

  const edit = { title: 'Changed', questionCount: 2, questionIds: singles.slice(3) }
  const edited = await save(id, edit)
  expect(edited.published).toEqual(first.published)
  expect(edited.draft).toMatchObject({ title: 'Changed', versionNumber: 2 })
  await publish(id)
  const second = await read(id)
  expect(second.published?.title).toBe('Changed')
  expect(second.history.map(({ versionNumber }) => versionNumber)).toEqual([2, 1])

  // The first version still draws what it had.
  const old = await drawForAttempt(db, first.published?.id ?? '')
  expect(old.map(({ question }) => question.id)).toEqual(singles.slice(0, 3))
  const audit = await db
    .select()
    .from(schema.auditEntries)
    .where(eq(schema.auditEntries.entityId, id))
  expect(audit.map(({ action }) => action)).toEqual([
    'assessment.published',
    'assessment.published',
  ])
})

test('a mock is not published until its blueprint can be filled', async () => {
  const pool = [...singles, ...set]
  const mock = { timeLimitMinutes: 10, questionIds: pool, questionCount: 4 }
  const { id } = await create('mock', { ...mock, blueprint: [rule(3)] })
  expect(await publish(id)).toMatchObject({
    published: false,
    problems: [{ code: 'blueprint_sum_mismatch', required: 4, actual: 3 }],
  })
  await save(id, { ...mock, questionCount: 9, blueprint: [rule(9)] })
  expect(await publish(id)).toMatchObject({
    published: false,
    problems: [{ code: 'blueprint_short', topicId, required: 9, available: 8 }],
    warnings: [{ code: 'pool_small', recommended: 18, available: 8 }],
  })
  await save(id, { ...mock, questionIds: set, questionCount: 2, blueprint: [rule(2)] })
  expect((await publish(id)).problems).toEqual([{ code: 'blueprint_splits_set' }])
  expect(await call('GET', `${studio}/${id}/preview`, undefined, 409)).toMatchObject(
    refusal('questions_unavailable'),
  )
  expect((await read(id)).status).toBe('draft')

  await save(id, { ...mock, blueprint: [rule(4)] })
  expect(await publish(id)).toMatchObject({ published: true, warnings: [] })
})

test('the preview shows one possible attempt without answers', async () => {
  const { id } = await create('mock', {
    timeLimitMinutes: 10,
    questionIds: [...singles, ...set],
    questionCount: 4,
    blueprint: [rule(4)],
  })
  const preview = await call<AssessmentPreview>('GET', `${studio}/${id}/preview`)
  expect(preview.questions).toHaveLength(4)
  expect([0, 3]).toContain(preview.questions.filter(({ setId }) => setId).length)
  expect(JSON.stringify(preview)).not.toMatch(/correctOptionKey|explanation/)
})

test('questions that changed after they were chosen stop publishing', async () => {
  const draftId = await newQuestion('Not published yet')
  const grown = await newSet(2)
  await bank('publish', grown)
  const questionIds = [draftId, ...grown]
  const { id } = await create('practice', { questionIds })
  const check = () => call<AssessmentCheck>('GET', `${studio}/${id}/check`)
  expect((await check()).problems).toEqual([
    { code: 'question_not_published', questionIds: [draftId] },
  ])
  await call('GET', `${studio}/${id}/preview`, undefined, 409)

  await bank('publish', [draftId])
  const [member] = await db
    .select()
    .from(schema.questions)
    .where(eq(schema.questions.id, grown[0] ?? ''))
  const setPath = `/question-bank/sets/${member?.setId}`
  await call('PUT', setPath, {
    instruction: 'Match the words',
    options,
    questions: [...grown.map((id, index) => ({ ...own(`Match ${index}`), id })), own('Added')],
  })
  // A draft in the set does not matter to students yet.
  expect((await check()).problems).toEqual([])
  await bank('publish', grown)
  expect((await check()).problems).toMatchObject([{ code: 'set_incomplete' }])
  await save(id, { questionIds, questionCount: 4 })
  expect((await publish(id)).published).toBe(true)
})

test('an archived test comes back with the version students saw', async () => {
  const { id } = await create('practice')
  await publish(id)
  const before = await read(id)
  await call('POST', `${studio}/${id}/archive`, undefined, 204)
  await call('POST', `${studio}/${id}/archive`, undefined, 204)
  expect((await read(id)).status).toBe('archived')

  await bank('archive', singles.slice(0, 1))
  expect((await publish(id)).problems).toEqual([
    { code: 'question_not_published', questionIds: singles.slice(0, 1) },
  ])
  // The version itself still works for attempts.
  expect(await drawForAttempt(db, before.published?.id ?? '')).toHaveLength(3)
  await bank('restore', singles.slice(0, 1))
  expect((await publish(id)).published).toBe(true)
  expect(await read(id)).toEqual(before)
})
