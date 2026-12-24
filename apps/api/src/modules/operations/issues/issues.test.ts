import { randomUUID } from 'node:crypto'
import { errorResponseSchema } from '@exam-prep/contracts/common'
import { issueListSchema, issueSchema } from '@exam-prep/contracts/issues'
import { eq } from 'drizzle-orm'
import { beforeAll, beforeEach, expect, test } from 'vitest'
import type { CurrentUser } from '../../../core/services'
import { createTestApp, createTestUser } from '../../../core/testing'
import { schema } from '../../../db'
import { createTestDatabase, type TestDatabase } from '../../../db/testing'

const path = '/v1/operations/issues'
let db: TestDatabase
let request: ReturnType<typeof createTestApp>['request']
let student: CurrentUser
let methodist: CurrentUser
let lesson: { id: string; lessonId: string }
let draft: { id: string }
let question: { id: string; questionId: string }

const one = <T>(rows: T[]) => {
  const [row] = rows
  if (!row) throw new Error('The test row was not saved')
  return row
}

beforeAll(async () => {
  db = await createTestDatabase()
  request = createTestApp({ db }).request
  student = await createTestUser(db, 'student')
  methodist = await createTestUser(db, 'methodist')

  const course = one(
    await db.insert(schema.courses).values({ slug: 'course', title: 'Course' }).returning(),
  )
  const { id: moduleId } = one(
    await db
      .insert(schema.modules)
      .values({ courseId: course.id, slug: 'module', title: 'Module' })
      .returning(),
  )
  const { id: lessonId } = one(
    await db.insert(schema.lessons).values({ moduleId, masteryPercent: 50 }).returning(),
  )
  const versions = await db
    .insert(schema.lessonVersions)
    .values([
      {
        lessonId,
        versionNumber: 1,
        title: 'Published lesson',
        videoProvider: 'test',
        videoKey: 'key',
        publishedBy: methodist.id,
        publishedAt: new Date(),
      },
      { lessonId, versionNumber: 2, title: 'Draft lesson' },
    ])
    .returning()
  lesson = one(versions)
  draft = one(versions.slice(1))

  const { id: questionId } = one(
    await db.insert(schema.questions).values({ type: 'multiple_choice', moduleId }).returning(),
  )
  const topic = one(await db.insert(schema.topics).values({ moduleId, title: 'Topic' }).returning())
  question = one(
    await db
      .insert(schema.questionVersions)
      .values({
        questionId,
        versionNumber: 3,
        topicId: topic.id,
        difficulty: 'easy',
        explanation: 'Because',
        prompt: 'Which one?',
        options: [
          { key: 'a', text: 'A' },
          { key: 'b', text: 'B' },
        ],
        correctOptionKey: 'a',
        isOriginal: true,
        contentHash: 'hash',
        publishedBy: methodist.id,
        publishedAt: new Date(),
      })
      .returning(),
  )
})
beforeEach(async () => {
  await db.delete(schema.issueReports)
})

const report = (
  target: { type: string; versionId: string } = { type: 'lesson', versionId: lesson.id },
  { message = 'A typo', key = randomUUID() as string } = {},
) =>
  request(path, { user: student, headers: { 'idempotency-key': key }, json: { target, message } })

async function reportId(...args: Parameters<typeof report>) {
  const response = await report(...args)
  expect(response.status).toBe(201)
  return ((await response.json()) as { id: string }).id
}

const list = async (query = '') =>
  issueListSchema.parse(await (await request(`${path}${query}`, { user: methodist })).json())
const change = (id: string, status: string, user: CurrentUser | undefined = methodist) =>
  request(`${path}/${id}`, { method: 'PATCH', user, json: { status } })
const errorCode = async (response: Response) =>
  errorResponseSchema.parse(await response.json()).error.code

test('a report keeps the ID and the version of its lesson or question', async () => {
  const first = await reportId()
  const second = await reportId({ type: 'question', versionId: question.id })
  expect((await list()).items).toMatchObject([
    {
      id: second,
      status: 'new',
      reporterId: student.id,
      target: {
        type: 'question',
        contentId: question.questionId,
        versionId: question.id,
        versionNumber: 3,
        title: 'Which one?',
      },
    },
    {
      id: first,
      message: 'A typo',
      target: {
        type: 'lesson',
        contentId: lesson.lessonId,
        versionId: lesson.id,
        versionNumber: 1,
        title: 'Published lesson',
      },
    },
  ])
})

test('a repeated report is saved once', async () => {
  const key = randomUUID()
  expect(await reportId(undefined, { key })).toBe(await reportId(undefined, { key }))
  expect((await list()).items).toHaveLength(1)
})

test('content the student cannot see and an empty text are refused', async () => {
  for (const target of [
    { type: 'lesson', versionId: draft.id },
    { type: 'question', versionId: lesson.id },
    { type: 'lesson', versionId: randomUUID() },
  ]) {
    expect((await report(target)).status).toBe(404)
  }
  expect((await report(undefined, { message: '  ' })).status).toBe(400)
  expect((await list()).items).toEqual([])
})

test('only a signed-in user reports, only staff read and handle reports', async () => {
  const id = await reportId()
  const json = { target: { type: 'lesson', versionId: lesson.id }, message: 'A typo' }
  const headers = { 'idempotency-key': 'key' }
  expect((await request(path, { headers, json })).status).toBe(401)
  expect((await request(path)).status).toBe(401)
  expect((await request(path, { user: student })).status).toBe(403)
  expect((await change(id, 'resolved', student)).status).toBe(403)
  expect((await list()).items[0]?.status).toBe('new')
})

test('staff move a report through its statuses', async () => {
  const id = await reportId()
  for (const status of ['in_progress', 'resolved', 'in_progress', 'rejected']) {
    const response = await change(id, status)
    expect(response.status).toBe(200)
    expect(issueSchema.parse(await response.json())).toMatchObject({
      status,
      handledBy: methodist.id,
    })
  }
  expect((await change(id, 'rejected')).status).toBe(200)
  for (const status of ['new', 'resolved']) {
    const refused = await change(id, status)
    expect([refused.status, await errorCode(refused)]).toEqual([409, 'issue_status_conflict'])
  }
  expect((await change(randomUUID(), 'resolved')).status).toBe(404)
})

test('the list has pages and a status filter', async () => {
  const ids: string[] = []
  for (let index = 0; index < 3; index += 1) ids.unshift(await reportId())
  // Equal times must not lose or repeat a report.
  await db.update(schema.issueReports).set({ createdAt: new Date(0) })
  const first = await list('?limit=2')
  const rest = await list(`?limit=2&cursor=${first.nextCursor}`)
  expect(first.items).toHaveLength(2)
  expect(rest.nextCursor).toBeNull()
  expect([...first.items, ...rest.items].map((issue) => issue.id).sort()).toEqual(ids.sort())

  const [id = ''] = ids
  await change(id, 'resolved')
  expect((await list('?status=resolved')).items.map((issue) => issue.id)).toEqual([id])
  expect((await list('?status=new')).items).toHaveLength(2)
  const [saved] = await db.select().from(schema.issueReports).where(eq(schema.issueReports.id, id))
  expect(saved?.handledBy).toBe(methodist.id)
})
