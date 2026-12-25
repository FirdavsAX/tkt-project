import {
  type CatalogErrorCode,
  type CourseList,
  courseListSchema,
  type FileLink,
  fileLinkSchema,
  type LessonContent,
  type LessonView,
  lessonViewSchema,
  maxResourceBytes,
  moduleDetailSchema,
  type Resource,
  resourceSchema,
  type StudioLesson,
  studioLessonListSchema,
  studioLessonSchema,
} from '@exam-prep/contracts/catalog'
import { and, eq } from 'drizzle-orm'
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import type { CurrentUser } from '../../core/services'
import { createTestApp, createTestUser } from '../../core/testing'
import { schema } from '../../db'
import { createTestDatabase, type TestDatabase } from '../../db/testing'
import type { Env } from '../../env'
import { routes } from './routes'

const missingId = '00000000-0000-4000-8000-000000000000'
const videoKey = 'dQw4w9WgXcQ'

let db: TestDatabase
let methodist: CurrentUser
let admin: CurrentUser
let student: CurrentUser
let buyer: CurrentUser
let courseId: string
let moduleId: string
let slugs = 0

const files = new Map<string, ArrayBuffer>()
const bucket = {
  put: async (key: string, body: ReadableStream) => {
    const content = await new Response(body).arrayBuffer()
    files.set(key, content)
    return { size: content.byteLength }
  },
  get: async (key: string) => {
    const content = files.get(key)
    return content ? { body: new Response(content).body, size: content.byteLength } : null
  },
  delete: async (key: string) => {
    files.delete(key)
  },
}
const env = {
  FILES: bucket,
  FILE_LINK_SECRET: 'a-test-secret-of-at-least-32-characters',
} as unknown as Env

let app: ReturnType<typeof createTestApp>['app']

beforeAll(async () => {
  db = await createTestDatabase()
  methodist = await createTestUser(db, 'methodist')
  admin = await createTestUser(db, 'admin')
  student = await createTestUser(db, 'student')
  buyer = await createTestUser(db, 'student')
  const access = {
    openModuleIds: async (_: unknown, userId: string) =>
      new Set(userId === buyer.id ? [moduleId] : []),
  }
  app = createTestApp({ db, services: { access } }).app
}, 30_000)

/** Every test gets its own course and module. */
beforeEach(async () => {
  files.clear()
  slugs += 1
  courseId = await create('/studio/courses', { slug: `course-${slugs}`, title: 'Course' })
  moduleId = await create(`/studio/courses/${courseId}/modules`, { slug: 'one', title: 'One' })
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

function call(method: string, path: string, user: CurrentUser | null, json?: unknown) {
  return app.request(
    `/v1/catalog${path}`,
    {
      method,
      headers: {
        ...(user && { 'x-test-user': JSON.stringify(user) }),
        ...(json !== undefined && { 'content-type': 'application/json' }),
      },
      ...(json !== undefined && { body: JSON.stringify(json) }),
    },
    env,
  )
}

async function create(path: string, json: unknown) {
  const response = await call('POST', path, methodist, json)
  expect(response.status).toBe(201)
  return ((await response.json()) as { id: string }).id
}

async function change(method: string, path: string, json?: unknown, user = methodist) {
  expect((await call(method, path, user, json)).status).toBe(204)
}

async function expectError(response: Response, status: number, code: CatalogErrorCode | string) {
  expect([response.status, await response.json()]).toEqual([
    status,
    { error: { code, message: expect.any(String) } },
  ])
}

const newLesson = (title = 'Lesson') =>
  create(`/studio/modules/${moduleId}/lessons`, { title, masteryPercent: 60 })

const content = (changes: Partial<LessonContent> = {}): LessonContent => ({
  title: 'Lesson',
  topicId: null,
  video: { provider: 'youtube', key: videoKey },
  explanation: 'Paid **text**',
  glossary: [{ term: 'Lexis', definition: 'Vocabulary' }],
  resourceIds: [],
  ...changes,
})

const saveDraft = (lessonId: string, changes?: Partial<LessonContent>) =>
  change('PUT', `/studio/lessons/${lessonId}/draft`, content(changes))
const publish = (lessonId: string) => change('POST', `/studio/lessons/${lessonId}/publish`)
const archive = (lessonId: string) => change('POST', `/studio/lessons/${lessonId}/archive`)

async function readStudio(lessonId: string): Promise<StudioLesson> {
  const response = await call('GET', `/studio/lessons/${lessonId}`, methodist)
  return studioLessonSchema.parse(await response.json())
}

async function readLesson(lessonId: string, user: CurrentUser): Promise<LessonView> {
  const response = await call('GET', `/lessons/${lessonId}`, user)
  expect(response.status).toBe(200)
  return lessonViewSchema.parse(await response.json())
}

function upload(
  headers: Record<string, string> = {},
  query = { title: 'Handout', fileName: "Mavzu (1) 'дарс'.pdf" },
  bindings = env,
) {
  return app.request(
    `/v1/catalog/studio/resources?${new URLSearchParams(query)}`,
    {
      method: 'POST',
      headers: {
        'x-test-user': JSON.stringify(methodist),
        'content-type': 'application/pdf',
        'content-length': '4',
        ...headers,
      },
      body: 'file',
    },
    bindings,
  )
}

async function newResource(): Promise<Resource> {
  const response = await upload()
  expect(response.status).toBe(201)
  return resourceSchema.parse(await response.json())
}

const open = (url: string) => app.request(url, {}, env)

// Who may call what

test('every endpoint refuses callers it is not for', async () => {
  const endpoints = routes.routes
    .filter((route) => route.method !== 'ALL')
    .map(({ method, path }) => `${method} ${path.replaceAll(/:\w+/g, missingId)}`)
  const checked = [...new Set(endpoints)].filter((name) => !name.includes('/files/'))
  expect(checked.length).toBeGreaterThan(15)

  for (const endpoint of checked) {
    const [method = '', path = ''] = endpoint.split(' ')
    const anonymous = await call(method, path, null)
    expect([endpoint, anonymous.status]).toEqual([endpoint, 401])
    if (!path.startsWith('/studio')) continue
    const refused = await call(method, path, student)
    expect([endpoint, refused.status]).toEqual([endpoint, 403])
  }
})

test('an admin edits content like a methodist', async () => {
  const lessonId = await newLesson()
  await change('PUT', `/studio/lessons/${lessonId}/draft`, content(), admin)
  await change('POST', `/studio/lessons/${lessonId}/publish`, undefined, admin)
  expect((await readLesson(lessonId, student)).title).toBe('Lesson')
})

test('unknown rows are not found', async () => {
  for (const [method, path, json] of [
    ['GET', `/modules/${missingId}`],
    ['GET', `/lessons/${missingId}`],
    ['PATCH', `/studio/courses/${missingId}`, { title: 'New' }],
    ['POST', `/studio/courses/${missingId}/modules`, { slug: 'x', title: 'X' }],
    ['PUT', `/studio/courses/${missingId}/module-order`, { ids: [missingId] }],
    ['PATCH', `/studio/modules/${missingId}`, { title: 'New' }],
    ['GET', `/studio/modules/${missingId}/topics`],
    ['POST', `/studio/modules/${missingId}/topics`, { title: 'X' }],
    ['PATCH', `/studio/topics/${missingId}`, { title: 'X' }],
    ['GET', `/studio/modules/${missingId}/lessons`],
    ['POST', `/studio/modules/${missingId}/lessons`, { title: 'X', masteryPercent: 60 }],
    ['GET', `/studio/lessons/${missingId}`],
    ['PATCH', `/studio/lessons/${missingId}`, { masteryPercent: 60 }],
    ['PUT', `/studio/lessons/${missingId}/draft`, content()],
    ['GET', `/studio/lessons/${missingId}/preview`],
    ['POST', `/studio/lessons/${missingId}/publish`],
    ['POST', `/studio/lessons/${missingId}/archive`],
    ['POST', `/studio/resources/${missingId}/link`],
  ] as const) {
    const response = await call(method, path, methodist, json)
    expect([method, path, response.status]).toEqual([method, path, 404])
  }
})

// Courses, modules and topics

test('the course list shows which modules are open for the user', async () => {
  const second = await create(`/studio/courses/${courseId}/modules`, { slug: 'two', title: 'Two' })
  const read = async (user: CurrentUser): Promise<CourseList['courses'][number] | undefined> => {
    const response = await call('GET', '/courses', user)
    const { courses } = courseListSchema.parse(await response.json())
    return courses.find((course) => course.id === courseId)
  }
  const access = (course: Awaited<ReturnType<typeof read>>) =>
    course?.modules.map((module) => [module.id, module.hasAccess])
  expect(access(await read(buyer))).toEqual([
    [moduleId, true],
    [second, false],
  ])
  expect(access(await read(student))).toEqual([
    [moduleId, false],
    [second, false],
  ])
})

test('courses and modules can be changed, and slugs do not repeat', async () => {
  await change('PATCH', `/studio/courses/${courseId}`, { description: 'About' })
  await change('PATCH', `/studio/courses/${courseId}`, {})
  await change('PATCH', `/studio/modules/${moduleId}`, { title: 'Renamed' })
  const response = await call('GET', '/courses', student)
  const { courses } = courseListSchema.parse(await response.json())
  expect(courses.find((course) => course.id === courseId)).toMatchObject({
    title: 'Course',
    description: 'About',
    modules: [{ title: 'Renamed' }],
  })

  const course = { slug: `course-${slugs}`, title: 'Again' }
  await expectError(await call('POST', '/studio/courses', methodist, course), 409, 'slug_taken')
  const module = { slug: 'one', title: 'Again' }
  const path = `/studio/courses/${courseId}/modules`
  await expectError(await call('POST', path, methodist, module), 409, 'slug_taken')
})

test('topics are added, renamed and ordered', async () => {
  const path = `/studio/modules/${moduleId}/topics`
  const a = await create(path, { title: 'A' })
  const b = await create(path, { title: 'B' })
  await expectError(await call('POST', path, methodist, { title: 'A' }), 409, 'topic_title_taken')
  await expectError(
    await call('PATCH', `/studio/topics/${b}`, methodist, { title: 'A' }),
    409,
    'topic_title_taken',
  )
  await change('PATCH', `/studio/topics/${b}`, { title: 'C' })
  await change('PUT', `/studio/modules/${moduleId}/topic-order`, { ids: [b, a] })
  expect(await (await call('GET', path, methodist)).json()).toEqual({
    topics: [
      { id: b, title: 'C' },
      { id: a, title: 'A' },
    ],
  })
})

test('modules and lessons keep the chosen order, and an outdated order is refused', async () => {
  const second = await create(`/studio/courses/${courseId}/modules`, { slug: 'two', title: 'Two' })
  await change('PUT', `/studio/courses/${courseId}/module-order`, { ids: [second, moduleId] })
  const courses = courseListSchema.parse(await (await call('GET', '/courses', student)).json())
  const course = courses.courses.find((item) => item.id === courseId)
  expect(course?.modules.map((module) => module.id)).toEqual([second, moduleId])

  const [a, b, c] = [await newLesson('A'), await newLesson('B'), await newLesson('C')]
  const order = `/studio/modules/${moduleId}/lesson-order`
  await change('PUT', order, { ids: [c, a.toUpperCase(), b] })
  await expectError(await call('PUT', order, methodist, { ids: [a, b] }), 409, 'order_outdated')
  await expectError(await call('PUT', order, methodist, { ids: [a, a, b] }), 400, 'invalid_request')

  const list = await call('GET', `/studio/modules/${moduleId}/lessons`, methodist)
  const { lessons } = studioLessonListSchema.parse(await list.json())
  expect(lessons.map((lesson) => lesson.title)).toEqual(['C', 'A', 'B'])

  for (const lessonId of [a, c]) await publish(lessonId)
  const detail = await call('GET', `/modules/${moduleId}`, student)
  const module = moduleDetailSchema.parse(await detail.json())
  expect(module.lessons.map((lesson) => lesson.id)).toEqual([c, a])
})

// Drafts, versions and archive

test('a draft is hidden from students until it is published', async () => {
  const lessonId = await newLesson()
  await saveDraft(lessonId)
  await expectError(await call('GET', `/lessons/${lessonId}`, buyer), 404, 'not_found')
  const before = await call('GET', `/modules/${moduleId}`, buyer)
  expect(moduleDetailSchema.parse(await before.json()).lessons).toEqual([])

  await publish(lessonId)
  expect(await readLesson(lessonId, buyer)).toMatchObject({ title: 'Lesson', masteryPercent: 60 })
  const after = await call('GET', `/modules/${moduleId}`, buyer)
  expect(moduleDetailSchema.parse(await after.json())).toMatchObject({
    hasAccess: true,
    lessons: [{ id: lessonId, hasVideo: true }],
  })
})

test('editing a published lesson opens a new draft and leaves the version as it was', async () => {
  const lessonId = await newLesson()
  const first = await newResource()
  const second = await newResource()
  await saveDraft(lessonId, { resourceIds: [second.id, first.id] })
  await publish(lessonId)
  const { published } = await readStudio(lessonId)
  expect(published?.resources).toEqual([second, first])

  await saveDraft(lessonId, { title: 'Edited', resourceIds: [] })
  await saveDraft(lessonId, { title: 'Edited twice', resourceIds: [first.id] })
  const edited = await readStudio(lessonId)
  expect(edited.published).toEqual(published)
  expect(edited.draft).toMatchObject({ versionNumber: 2, title: 'Edited twice' })
  expect((await readLesson(lessonId, buyer)).title).toBe('Lesson')

  await publish(lessonId)
  const republished = await readStudio(lessonId)
  expect(republished.draft).toBeNull()
  expect(republished.history.map((version) => version.versionNumber)).toEqual([2, 1])
  expect((await readLesson(lessonId, buyer)).title).toBe('Edited twice')

  // The first version still reads the same through the preview.
  const old = `/studio/lessons/${lessonId}/preview?versionId=${published?.id}`
  const view = lessonViewSchema.parse(await (await call('GET', old, methodist)).json())
  expect(view).toMatchObject({ title: 'Lesson', paidContent: { resources: [second, first] } })
})

test('a lesson without changes cannot be published again', async () => {
  const lessonId = await newLesson()
  await publish(lessonId)
  const path = `/studio/lessons/${lessonId}/publish`
  await expectError(await call('POST', path, methodist), 409, 'nothing_to_publish')
})

test('an archived lesson disappears for students and can come back', async () => {
  const lessonId = await newLesson()
  await publish(lessonId)
  await archive(lessonId)
  await archive(lessonId)
  await expectError(await call('GET', `/lessons/${lessonId}`, buyer), 404, 'not_found')
  expect(await readStudio(lessonId)).toMatchObject({ status: 'archived', history: [{}] })

  await publish(lessonId)
  expect((await readLesson(lessonId, buyer)).title).toBe('Lesson')

  const { auditEntries } = schema
  const entries = await db
    .select()
    .from(auditEntries)
    .where(and(eq(auditEntries.entityType, 'lesson'), eq(auditEntries.entityId, lessonId)))
  expect(entries.map((entry) => entry.action).sort()).toEqual([
    'lesson.archived',
    'lesson.published',
    'lesson.published',
  ])
  expect(entries.every((entry) => entry.actorId === methodist.id)).toBe(true)
})

test('the preview shows the draft with its paid content', async () => {
  const lessonId = await newLesson()
  await publish(lessonId)
  await saveDraft(lessonId, { title: 'Next' })
  const preview = await call('GET', `/studio/lessons/${lessonId}/preview`, methodist)
  expect(lessonViewSchema.parse(await preview.json())).toMatchObject({
    title: 'Next',
    paidContent: { explanation: 'Paid **text**' },
  })
  const other = await readStudio(await newLesson())
  const foreign = `/studio/lessons/${lessonId}/preview?versionId=${other.draft?.id}`
  await expectError(await call('GET', foreign, methodist), 404, 'not_found')
})

test('a draft refuses topics of other modules, missing files and bad input', async () => {
  const lessonId = await newLesson()
  const second = await create(`/studio/courses/${courseId}/modules`, { slug: 'two', title: 'Two' })
  const topicId = await create(`/studio/modules/${second}/topics`, { title: 'Other' })
  const path = `/studio/lessons/${lessonId}/draft`
  const send = (changes: object) =>
    call('PUT', path, methodist, { ...content(), title: 'Lost', ...changes })

  await expectError(await send({ topicId }), 422, 'topic_not_in_module')
  await expectError(await send({ resourceIds: [missingId] }), 422, 'resource_not_found')
  await expectError(
    await send({ video: { provider: 'youtube', key: 'https://youtu.be/x' } }),
    400,
    'invalid_request',
  )
  expect((await readStudio(lessonId)).draft?.title).toBe('Lesson')
})

test('the mastery threshold changes at once', async () => {
  const lessonId = await newLesson()
  await publish(lessonId)
  await change('PATCH', `/studio/lessons/${lessonId}`, { masteryPercent: 85 })
  expect((await readLesson(lessonId, student)).masteryPercent).toBe(85)
  const path = `/studio/lessons/${lessonId}`
  await expectError(
    await call('PATCH', path, methodist, { masteryPercent: 0 }),
    400,
    'invalid_request',
  )
})

// Paid content

test('without access the lesson and video are open, the paid content is not', async () => {
  const lessonId = await newLesson()
  const resource = await newResource()
  await saveDraft(lessonId, { resourceIds: [resource.id] })
  await publish(lessonId)

  const response = await call('GET', `/lessons/${lessonId}`, student)
  const text = await response.text()
  expect(lessonViewSchema.parse(JSON.parse(text))).toMatchObject({
    title: 'Lesson',
    video: { provider: 'youtube', key: videoKey },
    paidContent: null,
  })
  for (const secret of ['Paid', 'Lexis', resource.id]) expect(text).not.toContain(secret)

  expect((await readLesson(lessonId, buyer)).paidContent).toEqual({
    explanation: 'Paid **text**',
    glossary: [{ term: 'Lexis', definition: 'Vocabulary' }],
    resources: [resource],
  })
})

test('opening a lesson is counted', async () => {
  const lessonId = await newLesson()
  await publish(lessonId)
  await readLesson(lessonId, student)
  const { analyticsEvents } = schema
  const events = await db.select().from(analyticsEvents)
  expect(events).toContainEqual(
    expect.objectContaining({
      name: 'lesson_opened',
      userId: student.id,
      properties: { lessonId, moduleId },
    }),
  )
})

test('only a student with access gets a file link, and it stops working', async () => {
  const lessonId = await newLesson()
  const resource = await newResource()
  await saveDraft(lessonId, { resourceIds: [resource.id] })
  await publish(lessonId)
  const path = `/lessons/${lessonId}/resources/${resource.id}/link`
  await expectError(await call('POST', path, student), 403, 'access_required')

  const response = await call('POST', path, buyer)
  const link: FileLink = fileLinkSchema.parse(await response.json())
  const minutes = (Date.parse(link.expiresAt) - Date.now()) / 60_000
  expect(minutes).toBeGreaterThan(14)
  expect(minutes).toBeLessThanOrEqual(15)

  const file = await open(link.url)
  expect([file.status, await file.text()]).toEqual([200, 'file'])
  expect(file.headers.get('content-type')).toBe('application/pdf')
  expect(file.headers.get('cache-control')).toBe('private, no-store')
  expect(file.headers.get('content-disposition')).toBe(
    "attachment; filename*=UTF-8''Mavzu%20%281%29%20%27%D0%B4%D0%B0%D1%80%D1%81%27.pdf",
  )

  const other = await newResource()
  await expectError(await open(link.url.replace(resource.id, other.id)), 403, 'file_link_expired')
  vi.useFakeTimers({ now: Date.parse(link.expiresAt), toFake: ['Date'] })
  await expectError(await open(link.url), 403, 'file_link_expired')
})

test('a file outside the published version gets no link', async () => {
  const lessonId = await newLesson()
  const resource = await newResource()
  await publish(lessonId)
  await saveDraft(lessonId, { resourceIds: [resource.id] })
  const path = `/lessons/${lessonId}/resources/${resource.id}/link`
  await expectError(await call('POST', path, buyer), 404, 'not_found')
  const staff = await call('POST', `/studio/resources/${resource.id}/link`, methodist)
  const { url } = fileLinkSchema.parse(await staff.json())
  expect((await open(url)).status).toBe(200)
})

test('an upload must have an allowed type, size and name', async () => {
  for (const headers of [
    { 'content-type': 'text/html' },
    { 'content-length': '0' },
    { 'content-length': String(maxResourceBytes + 1) },
  ]) {
    await expectError(await upload(headers), 400, 'invalid_request')
  }
  const query = { title: 'Handout', fileName: '../secret.pdf' }
  await expectError(await upload({}, query), 400, 'invalid_request')
  expect(files.size).toBe(0)
})

test('without file storage an upload is refused and an existing link finds nothing', async () => {
  const { FILES: _, ...bindings } = env
  await expectError(await upload({}, undefined, bindings), 409, 'file_storage_off')

  const resource = await newResource()
  const staff = await call('POST', `/studio/resources/${resource.id}/link`, methodist)
  const { url } = fileLinkSchema.parse(await staff.json())
  await expectError(await app.request(url, {}, bindings), 404, 'not_found')
})

test('a file whose record is not saved does not stay in the storage', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const unknown = { ...methodist, id: missingId }
  const response = await upload({ 'x-test-user': JSON.stringify(unknown) })
  expect(response.status).toBe(500)
  expect(files.size).toBe(0)
})
