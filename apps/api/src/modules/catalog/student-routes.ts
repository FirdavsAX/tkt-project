import {
  courseListSchema,
  fileLinkQuerySchema,
  fileLinkSchema,
  lessonParamsSchema,
  lessonResourceParamsSchema,
  lessonViewSchema,
  moduleDetailSchema,
  moduleParamsSchema,
  resourceParamsSchema,
} from '@exam-prep/contracts/catalog'
import type { Context } from 'hono'
import { notFound } from '../../core/errors'
import { currentUser, requireModuleAccess } from '../../core/guards'
import { afterResponse } from '../../core/request'
import { apiRoute } from '../../core/route'
import { type AppEnv, createRouter } from '../../module'
import { recordEvent } from '../operations/events'
import { catalogError } from './data/errors'
import { createFileLink, fileHeaders, findResource } from './data/files'
import {
  findPublishedLesson,
  listPublishedLessons,
  versionHasResource,
  viewLesson,
} from './data/lessons'
import { findModule, listCourses, listTopics } from './data/structure'
import { isFileLinkValid } from './domain/file-link'

const openModules = (c: Context<AppEnv>) =>
  c.var.services.access.openModuleIds(c.var.db, currentUser(c).id)

export const studentRoutes = createRouter()

studentRoutes.openapi(
  apiRoute(
    { auth: 'user' },
    {
      method: 'get',
      path: '/courses',
      responses: {
        200: {
          description: 'Every course with its modules',
          content: { 'application/json': { schema: courseListSchema } },
        },
      },
    },
  ),
  async (c) => c.json({ courses: await listCourses(c.var.db, await openModules(c)) }, 200),
)

studentRoutes.openapi(
  apiRoute(
    { auth: 'user' },
    {
      method: 'get',
      path: '/modules/{moduleId}',
      request: { params: moduleParamsSchema },
      responses: {
        200: {
          description: 'The module with its topics and published lessons',
          content: { 'application/json': { schema: moduleDetailSchema } },
        },
      },
    },
  ),
  async (c) => {
    const { moduleId } = c.req.valid('param')
    const { id, courseId, slug, title, description } = await findModule(c.var.db, moduleId)
    const [open, topics, lessons] = await Promise.all([
      openModules(c),
      listTopics(c.var.db, id),
      listPublishedLessons(c.var.db, id),
    ])
    const hasAccess = open.has(id)
    return c.json({ id, courseId, slug, title, description, hasAccess, topics, lessons }, 200)
  },
)

studentRoutes.openapi(
  apiRoute(
    { auth: 'user' },
    {
      method: 'get',
      path: '/lessons/{lessonId}',
      request: { params: lessonParamsSchema },
      responses: {
        200: {
          description: 'The published lesson. Paid content only when the module is open',
          content: { 'application/json': { schema: lessonViewSchema } },
        },
      },
    },
  ),
  async (c) => {
    const { db } = c.var
    const found = await findPublishedLesson(db, c.req.valid('param').lessonId)
    const { id: lessonId, moduleId } = found.lesson
    const open = await openModules(c)
    const view = await viewLesson(db, found, open.has(moduleId))
    const userId = currentUser(c).id
    afterResponse(c, () =>
      recordEvent(db, { name: 'lesson_opened', userId, properties: { lessonId, moduleId } }),
    )
    return c.json(view, 200)
  },
)

studentRoutes.openapi(
  apiRoute(
    { auth: 'user' },
    {
      method: 'post',
      path: '/lessons/{lessonId}/resources/{resourceId}/link',
      request: { params: lessonResourceParamsSchema },
      responses: {
        200: {
          description: 'A link to the file that works for a short time',
          content: { 'application/json': { schema: fileLinkSchema } },
        },
      },
    },
  ),
  async (c) => {
    const { lessonId, resourceId } = c.req.valid('param')
    const { lesson, version } = await findPublishedLesson(c.var.db, lessonId)
    await requireModuleAccess(c, lesson.moduleId)
    if (!(await versionHasResource(c.var.db, version.id, resourceId))) throw notFound()
    return c.json(await createFileLink(c.env, c.req.url, resourceId), 200)
  },
)

// Public because a browser opens it without the session. The signature is the permission.
studentRoutes.openapi(
  apiRoute(
    { auth: 'public' },
    {
      method: 'get',
      path: '/files/{resourceId}',
      request: { params: resourceParamsSchema, query: fileLinkQuerySchema },
      responses: { 200: { description: 'The file' } },
    },
  ),
  async (c) => {
    const { resourceId } = c.req.valid('param')
    const link = { resourceId, ...c.req.valid('query') }
    if (!(await isFileLinkValid(c.env.FILE_LINK_SECRET, link, new Date()))) {
      throw catalogError(403, 'file_link_expired', 'The link no longer works')
    }
    const resource = await findResource(c.var.db, resourceId)
    const file = await c.env.FILES?.get(resource.objectKey)
    if (!file) throw notFound()
    return c.body(file.body, 200, {
      ...fileHeaders(resource),
      'content-length': String(file.size),
    })
  },
)
