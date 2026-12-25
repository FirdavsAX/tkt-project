import {
  attemptListQuerySchema,
  attemptListSchema,
  attemptParamsSchema,
  attemptSchema,
  attemptSummarySchema,
  saveAnswersSchema,
  studentAssessmentListQuerySchema,
  studentAssessmentListSchema,
  studentAssessmentSchema,
} from '@exam-prep/contracts/assessment-attempts'
import { assessmentParamsSchema } from '@exam-prep/contracts/assessment-authoring'
import { idempotencyHeadersSchema } from '@exam-prep/contracts/common'
import type { z } from '@hono/zod-openapi'
import type { Context } from 'hono'
import { currentUser, requireModuleAccess } from '../../../core/guards'
import { runOnce } from '../../../core/idempotency'
import { afterResponse } from '../../../core/request'
import { apiRoute, type RouteRules } from '../../../core/route'
import { type AppEnv, createRouter } from '../../../module'
import { recordEvent } from '../../operations/events'
import { findModuleId, listTests, readTest } from './assessments'
import { saveAnswers, startAttempt, submitAttempt } from './lifecycle'
import { listAttempts, readSummary, viewAttempt } from './view'

const student = { auth: 'user' } satisfies RouteRules
const change = { ...student, checkSession: true } satisfies RouteRules

const json = <T extends z.ZodType>(schema: T) => ({ content: { 'application/json': { schema } } })
const ok = <T extends z.ZodType>(description: string, schema: T) => ({
  200: { description, ...json(schema) },
})

const openModules = (c: Context<AppEnv>) =>
  c.var.services.access.openModuleIds(c.var.db, currentUser(c).id)

export const attemptRoutes = createRouter()

attemptRoutes.openapi(
  apiRoute(student, {
    method: 'get',
    path: '/assessments',
    request: { query: studentAssessmentListQuerySchema },
    responses: ok('Published tests of the module', studentAssessmentListSchema),
  }),
  async (c) => {
    const query = c.req.valid('query')
    const open = await openModules(c)
    return c.json({ assessments: await listTests(c.var.db, currentUser(c).id, open, query) }, 200)
  },
)

attemptRoutes.openapi(
  apiRoute(student, {
    method: 'get',
    path: '/assessments/{assessmentId}',
    request: { params: assessmentParamsSchema },
    responses: ok('The published test, without its questions', studentAssessmentSchema),
  }),
  async (c) => {
    const { assessmentId } = c.req.valid('param')
    const open = await openModules(c)
    return c.json(await readTest(c.var.db, currentUser(c).id, open, assessmentId), 200)
  },
)

attemptRoutes.openapi(
  apiRoute(change, {
    method: 'post',
    path: '/assessments/{assessmentId}/attempts',
    description: 'Needs access to the module. An open attempt continues instead of a new one',
    request: { headers: idempotencyHeadersSchema, params: assessmentParamsSchema },
    responses: ok('The attempt, new or already open', attemptSchema),
  }),
  async (c) => {
    const { db } = c.var
    const { assessmentId } = c.req.valid('param')
    const userId = currentUser(c).id
    await requireModuleAccess(c, await findModuleId(db, assessmentId))
    let isNew = false
    // Only the ID is stored with the key, not all the questions.
    const { body } = await runOnce(c, 'attempt.start', async (tx) => {
      const started = await startAttempt(tx, userId, assessmentId)
      isNew = started.isNew
      return { status: 200, body: { attemptId: started.attemptId } }
    })
    const summary = await readSummary(db, userId, body.attemptId)
    if (isNew) {
      const properties = { attemptId: summary.id, moduleId: summary.moduleId }
      afterResponse(c, () => recordEvent(db, { name: 'attempt_started', userId, properties }))
    }
    return c.json(await viewAttempt(db, userId, summary), 200)
  },
)

attemptRoutes.openapi(
  apiRoute(student, {
    method: 'get',
    path: '/attempts',
    description: 'Scores stay visible after access to the module ends',
    request: { query: attemptListQuerySchema },
    responses: ok("The student's attempts, newest first", attemptListSchema),
  }),
  async (c) => c.json(await listAttempts(c.var.db, currentUser(c).id, c.req.valid('query')), 200),
)

attemptRoutes.openapi(
  apiRoute(student, {
    method: 'get',
    path: '/attempts/{attemptId}',
    description: 'Needs access to the module. Correct answers come only after the attempt closes',
    request: { params: attemptParamsSchema },
    responses: ok('The attempt with its questions and saved answers', attemptSchema),
  }),
  async (c) => {
    const userId = currentUser(c).id
    const summary = await readSummary(c.var.db, userId, c.req.valid('param').attemptId)
    await requireModuleAccess(c, summary.moduleId)
    return c.json(await viewAttempt(c.var.db, userId, summary), 200)
  },
)

attemptRoutes.openapi(
  apiRoute(student, {
    method: 'put',
    path: '/attempts/{attemptId}/answers',
    description: 'Send only what changed. Refused once the attempt is closed or its time is over',
    request: {
      params: attemptParamsSchema,
      body: { required: true, ...json(saveAnswersSchema) },
    },
    responses: { 204: { description: 'Saved' } },
  }),
  async (c) => {
    const { attemptId } = c.req.valid('param')
    await saveAnswers(c.var.db, currentUser(c).id, attemptId, c.req.valid('json').answers)
    return c.body(null, 204)
  },
)

attemptRoutes.openapi(
  apiRoute(change, {
    method: 'post',
    path: '/attempts/{attemptId}/submit',
    description: 'Grades the saved answers. Repeating it returns the same result',
    request: { params: attemptParamsSchema },
    responses: ok('The closed attempt with its result', attemptSummarySchema),
  }),
  async (c) => {
    const { db } = c.var
    const userId = currentUser(c).id
    const { attemptId } = c.req.valid('param')
    const isSubmitted = await submitAttempt(db, userId, attemptId)
    const summary = await readSummary(db, userId, attemptId)
    if (isSubmitted) {
      const properties = { attemptId, moduleId: summary.moduleId }
      afterResponse(c, () => recordEvent(db, { name: 'attempt_submitted', userId, properties }))
    }
    return c.json(summary, 200)
  },
)
