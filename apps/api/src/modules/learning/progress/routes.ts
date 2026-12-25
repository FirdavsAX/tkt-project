import { lessonParamsSchema } from '@exam-prep/contracts/catalog'
import {
  lessonProgressSchema,
  nextStepsSchema,
  progressQuerySchema,
  progressSchema,
  saveVideoPositionSchema,
} from '@exam-prep/contracts/learning-progress'
import type { z } from '@hono/zod-openapi'
import { currentUser } from '../../../core/guards'
import { afterResponse } from '../../../core/request'
import { apiRoute, type RouteRules } from '../../../core/route'
import { createRouter } from '../../../module'
import { recordEvent } from '../../operations/events'
import { completeLesson, openLesson, readProgress, saveVideoPosition } from './lessons'
import { readNextSteps } from './next-steps'

// Lessons and their videos are free, so nothing here asks for access to the module.
const student = { auth: 'user' } satisfies RouteRules

const json = <T extends z.ZodType>(schema: T) => ({ content: { 'application/json': { schema } } })
const ok = <T extends z.ZodType>(description: string, schema: T) => ({
  200: { description, ...json(schema) },
})

export const progressRoutes = createRouter()

progressRoutes.openapi(
  apiRoute(student, {
    method: 'get',
    path: '/progress',
    request: { query: progressQuerySchema },
    responses: ok('Completion and mastery of each module and its lessons', progressSchema),
  }),
  async (c) => {
    const { moduleId } = c.req.valid('query')
    return c.json(await readProgress(c.var.db, currentUser(c).id, moduleId), 200)
  },
)

progressRoutes.openapi(
  apiRoute(student, {
    method: 'get',
    path: '/next-steps',
    responses: ok('What to do next. The first step is the main one', nextStepsSchema),
  }),
  async (c) => {
    const { db, services } = c.var
    const userId = currentUser(c).id
    const open = await services.access.openModuleIds(db, userId)
    return c.json({ steps: await readNextSteps(db, userId, open) }, 200)
  },
)

progressRoutes.openapi(
  apiRoute(student, {
    method: 'post',
    path: '/lessons/{lessonId}/open',
    description: 'Call it whenever the lesson screen opens. It marks the lesson as started',
    request: { params: lessonParamsSchema },
    responses: ok('Progress in the lesson and where its video stopped', lessonProgressSchema),
  }),
  async (c) => {
    const { lessonId } = c.req.valid('param')
    return c.json(await openLesson(c.var.db, currentUser(c).id, lessonId), 200)
  },
)

progressRoutes.openapi(
  apiRoute(student, {
    method: 'post',
    path: '/lessons/{lessonId}/complete',
    description: 'Finishes the lesson, whatever the test score. Repeating it changes nothing',
    request: { params: lessonParamsSchema },
    responses: ok('Progress in the finished lesson', lessonProgressSchema),
  }),
  async (c) => {
    const { db } = c.var
    const { lessonId } = c.req.valid('param')
    const userId = currentUser(c).id
    const { progress, moduleId, isNew } = await completeLesson(db, userId, lessonId)
    if (isNew) {
      const properties = { lessonId, moduleId }
      afterResponse(c, () => recordEvent(db, { name: 'lesson_completed', userId, properties }))
    }
    return c.json(progress, 200)
  },
)

progressRoutes.openapi(
  apiRoute(student, {
    method: 'put',
    path: '/lessons/{lessonId}/video-position',
    description: 'Send it from time to time and on pause, not every second',
    request: {
      params: lessonParamsSchema,
      body: { required: true, ...json(saveVideoPositionSchema) },
    },
    responses: { 204: { description: 'Saved' } },
  }),
  async (c) => {
    const { lessonId } = c.req.valid('param')
    await saveVideoPosition(c.var.db, currentUser(c).id, lessonId, c.req.valid('json'))
    return c.body(null, 204)
  },
)
