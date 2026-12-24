import {
  courseParamsSchema,
  createCourseSchema,
  createdSchema,
  createLessonSchema,
  createModuleSchema,
  fileLinkSchema,
  lessonContentSchema,
  lessonParamsSchema,
  lessonViewSchema,
  moduleParamsSchema,
  orderSchema,
  previewQuerySchema,
  resourceContentTypes,
  resourceParamsSchema,
  resourceSchema,
  studioLessonListSchema,
  studioLessonSchema,
  topicInputSchema,
  topicListSchema,
  topicParamsSchema,
  updateCourseSchema,
  updateLessonSchema,
  updateModuleSchema,
  uploadHeadersSchema,
  uploadQuerySchema,
} from '@exam-prep/contracts/catalog'
import type { z } from '@hono/zod-openapi'
import { AppError } from '../../core/errors'
import { currentUser } from '../../core/guards'
import { apiRoute, type RouteRules } from '../../core/route'
import { createRouter } from '../../module'
import { createFileLink, findResource, saveResource } from './data/files'
import {
  archiveLesson,
  createLesson,
  findPreview,
  listStudioLessons,
  publishLesson,
  readStudioLesson,
  saveDraft,
  updateLesson,
  viewLesson,
} from './data/lessons'
import {
  createCourse,
  createModule,
  createTopic,
  findModule,
  listTopics,
  orderLessons,
  orderModules,
  orderTopics,
  renameTopic,
  updateCourse,
  updateModule,
} from './data/structure'

const read = { auth: ['methodist', 'admin'] } satisfies RouteRules
const change = { ...read, checkSession: true } satisfies RouteRules

const json = <T extends z.ZodType>(schema: T) => ({ content: { 'application/json': { schema } } })
const body = <T extends z.ZodType>(schema: T) => ({ required: true, ...json(schema) })
const ok = <T extends z.ZodType>(description: string, schema: T) => ({
  200: { description, ...json(schema) },
})
const created = { 201: { description: 'Created', ...json(createdSchema) } }
const saved = { 204: { description: 'Saved' } }

export const studioRoutes = createRouter()

// Courses, modules and topics

studioRoutes.openapi(
  apiRoute(change, {
    method: 'post',
    path: '/courses',
    request: { body: body(createCourseSchema) },
    responses: created,
  }),
  async (c) => c.json(await createCourse(c.var.db, c.req.valid('json')), 201),
)

studioRoutes.openapi(
  apiRoute(change, {
    method: 'patch',
    path: '/courses/{courseId}',
    request: { params: courseParamsSchema, body: body(updateCourseSchema) },
    responses: saved,
  }),
  async (c) => {
    await updateCourse(c.var.db, c.req.valid('param').courseId, c.req.valid('json'))
    return c.body(null, 204)
  },
)

studioRoutes.openapi(
  apiRoute(change, {
    method: 'post',
    path: '/courses/{courseId}/modules',
    request: { params: courseParamsSchema, body: body(createModuleSchema) },
    responses: created,
  }),
  async (c) =>
    c.json(await createModule(c.var.db, c.req.valid('param').courseId, c.req.valid('json')), 201),
)

studioRoutes.openapi(
  apiRoute(change, {
    method: 'put',
    path: '/courses/{courseId}/module-order',
    request: { params: courseParamsSchema, body: body(orderSchema) },
    responses: saved,
  }),
  async (c) => {
    await orderModules(c.var.db, c.req.valid('param').courseId, c.req.valid('json').ids)
    return c.body(null, 204)
  },
)

studioRoutes.openapi(
  apiRoute(change, {
    method: 'patch',
    path: '/modules/{moduleId}',
    request: { params: moduleParamsSchema, body: body(updateModuleSchema) },
    responses: saved,
  }),
  async (c) => {
    await updateModule(c.var.db, c.req.valid('param').moduleId, c.req.valid('json'))
    return c.body(null, 204)
  },
)

studioRoutes.openapi(
  apiRoute(read, {
    method: 'get',
    path: '/modules/{moduleId}/topics',
    request: { params: moduleParamsSchema },
    responses: ok('Topics in order', topicListSchema),
  }),
  async (c) => {
    const { id } = await findModule(c.var.db, c.req.valid('param').moduleId)
    return c.json({ topics: await listTopics(c.var.db, id) }, 200)
  },
)

studioRoutes.openapi(
  apiRoute(change, {
    method: 'post',
    path: '/modules/{moduleId}/topics',
    request: { params: moduleParamsSchema, body: body(topicInputSchema) },
    responses: created,
  }),
  async (c) =>
    c.json(
      await createTopic(c.var.db, c.req.valid('param').moduleId, c.req.valid('json').title),
      201,
    ),
)

studioRoutes.openapi(
  apiRoute(change, {
    method: 'put',
    path: '/modules/{moduleId}/topic-order',
    request: { params: moduleParamsSchema, body: body(orderSchema) },
    responses: saved,
  }),
  async (c) => {
    await orderTopics(c.var.db, c.req.valid('param').moduleId, c.req.valid('json').ids)
    return c.body(null, 204)
  },
)

studioRoutes.openapi(
  apiRoute(change, {
    method: 'patch',
    path: '/topics/{topicId}',
    request: { params: topicParamsSchema, body: body(topicInputSchema) },
    responses: saved,
  }),
  async (c) => {
    await renameTopic(c.var.db, c.req.valid('param').topicId, c.req.valid('json').title)
    return c.body(null, 204)
  },
)

// Lessons

studioRoutes.openapi(
  apiRoute(read, {
    method: 'get',
    path: '/modules/{moduleId}/lessons',
    request: { params: moduleParamsSchema },
    responses: ok('Lessons of every status, in order', studioLessonListSchema),
  }),
  async (c) => {
    const { id } = await findModule(c.var.db, c.req.valid('param').moduleId)
    return c.json({ lessons: await listStudioLessons(c.var.db, id) }, 200)
  },
)

studioRoutes.openapi(
  apiRoute(change, {
    method: 'post',
    path: '/modules/{moduleId}/lessons',
    request: { params: moduleParamsSchema, body: body(createLessonSchema) },
    responses: created,
  }),
  async (c) => {
    const { moduleId } = c.req.valid('param')
    const lesson = await createLesson(c.var.db, moduleId, c.req.valid('json'), currentUser(c).id)
    return c.json(lesson, 201)
  },
)

studioRoutes.openapi(
  apiRoute(change, {
    method: 'put',
    path: '/modules/{moduleId}/lesson-order',
    request: { params: moduleParamsSchema, body: body(orderSchema) },
    responses: saved,
  }),
  async (c) => {
    await orderLessons(c.var.db, c.req.valid('param').moduleId, c.req.valid('json').ids)
    return c.body(null, 204)
  },
)

studioRoutes.openapi(
  apiRoute(read, {
    method: 'get',
    path: '/lessons/{lessonId}',
    request: { params: lessonParamsSchema },
    responses: ok('The lesson with its draft and history', studioLessonSchema),
  }),
  async (c) => c.json(await readStudioLesson(c.var.db, c.req.valid('param').lessonId), 200),
)

studioRoutes.openapi(
  apiRoute(change, {
    method: 'patch',
    path: '/lessons/{lessonId}',
    description: 'Applies at once, without a new version',
    request: { params: lessonParamsSchema, body: body(updateLessonSchema) },
    responses: saved,
  }),
  async (c) => {
    const { masteryPercent } = c.req.valid('json')
    await updateLesson(c.var.db, c.req.valid('param').lessonId, masteryPercent)
    return c.body(null, 204)
  },
)

studioRoutes.openapi(
  apiRoute(change, {
    method: 'put',
    path: '/lessons/{lessonId}/draft',
    description: 'Replaces the draft. Editing a published lesson opens a new draft',
    request: { params: lessonParamsSchema, body: body(lessonContentSchema) },
    responses: saved,
  }),
  async (c) => {
    const { lessonId } = c.req.valid('param')
    await saveDraft(c.var.db, lessonId, c.req.valid('json'), currentUser(c).id)
    return c.body(null, 204)
  },
)

studioRoutes.openapi(
  apiRoute(read, {
    method: 'get',
    path: '/lessons/{lessonId}/preview',
    request: { params: lessonParamsSchema, query: previewQuerySchema },
    responses: ok('The lesson as a student with access sees it', lessonViewSchema),
  }),
  async (c) => {
    const { versionId } = c.req.valid('query')
    const found = await findPreview(c.var.db, c.req.valid('param').lessonId, versionId)
    return c.json(await viewLesson(c.var.db, found, true), 200)
  },
)

studioRoutes.openapi(
  apiRoute(change, {
    method: 'post',
    path: '/lessons/{lessonId}/publish',
    description: 'Publishes the draft, or brings back an archived lesson',
    request: { params: lessonParamsSchema },
    responses: { 204: { description: 'Published' } },
  }),
  async (c) => {
    await publishLesson(c.var.db, c.req.valid('param').lessonId, currentUser(c).id)
    return c.body(null, 204)
  },
)

studioRoutes.openapi(
  apiRoute(change, {
    method: 'post',
    path: '/lessons/{lessonId}/archive',
    request: { params: lessonParamsSchema },
    responses: { 204: { description: 'Archived' } },
  }),
  async (c) => {
    await archiveLesson(c.var.db, c.req.valid('param').lessonId, currentUser(c).id)
    return c.body(null, 204)
  },
)

// Files

studioRoutes.openapi(
  apiRoute(change, {
    method: 'post',
    path: '/resources',
    description: 'The request body is the file itself',
    request: {
      headers: uploadHeadersSchema,
      query: uploadQuerySchema,
      body: {
        content: Object.fromEntries(
          resourceContentTypes.map((type) => [
            type,
            { schema: { type: 'string' as const, format: 'binary' } },
          ]),
        ),
      },
    },
    responses: { 201: { description: 'Uploaded', ...json(resourceSchema) } },
  }),
  async (c) => {
    const file = c.req.raw.body
    if (!file) throw new AppError(400, 'invalid_request', 'Send the file as the request body')
    const resource = await saveResource(
      { env: c.env, db: c.var.db },
      {
        ...c.req.valid('query'),
        contentType: c.req.valid('header')['content-type'],
        body: file,
      },
      currentUser(c).id,
    )
    return c.json(resource, 201)
  },
)

studioRoutes.openapi(
  apiRoute(read, {
    method: 'post',
    path: '/resources/{resourceId}/link',
    request: { params: resourceParamsSchema },
    responses: ok('A link to the file that works for a short time', fileLinkSchema),
  }),
  async (c) => {
    const { id } = await findResource(c.var.db, c.req.valid('param').resourceId)
    return c.json(await createFileLink(c.env, c.req.url, id), 200)
  },
)
