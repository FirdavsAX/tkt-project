import {
  assessmentCheckSchema,
  assessmentContentSchema,
  assessmentDefaultsSchema,
  assessmentListQuerySchema,
  assessmentListSchema,
  assessmentParamsSchema,
  assessmentPreviewSchema,
  assessmentSchema,
  createAssessmentSchema,
  publishAssessmentResultSchema,
  updateAssessmentSchema,
} from '@exam-prep/contracts/assessment-authoring'
import { idempotencyHeadersSchema } from '@exam-prep/contracts/common'
import type { z } from '@hono/zod-openapi'
import { currentUser } from '../../../core/guards'
import { runOnce } from '../../../core/idempotency'
import { apiRoute, type RouteRules } from '../../../core/route'
import { createRouter } from '../../../module'
import {
  archiveAssessment,
  checkAssessment,
  createAssessment,
  listAssessments,
  moveToLesson,
  previewAssessment,
  publishAssessment,
  readAssessment,
  saveDraft,
} from './assessments'
import { readDefaults } from './settings'

const read = { auth: ['methodist', 'admin'] } satisfies RouteRules
const change = { ...read, checkSession: true } satisfies RouteRules

const json = <T extends z.ZodType>(schema: T) => ({ content: { 'application/json': { schema } } })
const body = <T extends z.ZodType>(schema: T) => ({ required: true as const, ...json(schema) })
const ok = <T extends z.ZodType>(description: string, schema: T) => ({
  200: { description, ...json(schema) },
})

export const authoringRoutes = createRouter()

authoringRoutes.openapi(
  apiRoute(read, {
    method: 'get',
    path: '/studio/assessment-defaults',
    responses: ok('Settings a new test starts with', assessmentDefaultsSchema),
  }),
  async (c) => c.json(await readDefaults(c.var.db), 200),
)

authoringRoutes.openapi(
  apiRoute(read, {
    method: 'get',
    path: '/studio/assessments',
    request: { query: assessmentListQuerySchema },
    responses: ok('Tests of the module, last changed first', assessmentListSchema),
  }),
  async (c) => c.json({ assessments: await listAssessments(c.var.db, c.req.valid('query')) }, 200),
)

authoringRoutes.openapi(
  apiRoute(change, {
    method: 'post',
    path: '/studio/assessments',
    request: { headers: idempotencyHeadersSchema, body: body(createAssessmentSchema) },
    responses: { 201: { description: 'The new draft', ...json(assessmentSchema) } },
  }),
  async (c) => {
    const input = c.req.valid('json')
    const result = await runOnce(c, 'assessment.create', async (tx) => ({
      status: 201,
      body: await createAssessment(tx, input, currentUser(c).id),
    }))
    return c.json(result.body, result.status)
  },
)

authoringRoutes.openapi(
  apiRoute(read, {
    method: 'get',
    path: '/studio/assessments/{assessmentId}',
    request: { params: assessmentParamsSchema },
    responses: ok('The test with its draft and history', assessmentSchema),
  }),
  async (c) => c.json(await readAssessment(c.var.db, c.req.valid('param').assessmentId), 200),
)

authoringRoutes.openapi(
  apiRoute(change, {
    method: 'patch',
    path: '/studio/assessments/{assessmentId}',
    description: 'Applies at once, without a new version',
    request: { params: assessmentParamsSchema, body: body(updateAssessmentSchema) },
    responses: { 204: { description: 'Saved' } },
  }),
  async (c) => {
    const { assessmentId } = c.req.valid('param')
    await moveToLesson(c.var.db, assessmentId, c.req.valid('json').lessonId)
    return c.body(null, 204)
  },
)

authoringRoutes.openapi(
  apiRoute(change, {
    method: 'put',
    path: '/studio/assessments/{assessmentId}/draft',
    description: 'Replaces the draft. Editing a published test opens a new draft',
    request: { params: assessmentParamsSchema, body: body(assessmentContentSchema) },
    responses: ok('The test with the saved draft', assessmentSchema),
  }),
  async (c) => {
    const { assessmentId } = c.req.valid('param')
    const content = c.req.valid('json')
    return c.json(await saveDraft(c.var.db, assessmentId, content, currentUser(c).id), 200)
  },
)

authoringRoutes.openapi(
  apiRoute(read, {
    method: 'get',
    path: '/studio/assessments/{assessmentId}/check',
    request: { params: assessmentParamsSchema },
    responses: ok('What stops the newest version from being published', assessmentCheckSchema),
  }),
  async (c) => c.json(await checkAssessment(c.var.db, c.req.valid('param').assessmentId), 200),
)

authoringRoutes.openapi(
  apiRoute(read, {
    method: 'get',
    path: '/studio/assessments/{assessmentId}/preview',
    request: { params: assessmentParamsSchema },
    responses: ok('The newest version as a student could get it', assessmentPreviewSchema),
  }),
  async (c) => c.json(await previewAssessment(c.var.db, c.req.valid('param').assessmentId), 200),
)

authoringRoutes.openapi(
  apiRoute(change, {
    method: 'post',
    path: '/studio/assessments/{assessmentId}/publish',
    description: 'Publishes the draft, or brings back an archived test. Problems stop it',
    request: { params: assessmentParamsSchema },
    responses: ok('Whether it was published, and why not', publishAssessmentResultSchema),
  }),
  async (c) => {
    const { assessmentId } = c.req.valid('param')
    return c.json(await publishAssessment(c.var.db, assessmentId, currentUser(c).id), 200)
  },
)

authoringRoutes.openapi(
  apiRoute(change, {
    method: 'post',
    path: '/studio/assessments/{assessmentId}/archive',
    request: { params: assessmentParamsSchema },
    responses: { 204: { description: 'Archived' } },
  }),
  async (c) => {
    await archiveAssessment(c.var.db, c.req.valid('param').assessmentId, currentUser(c).id)
    return c.body(null, 204)
  },
)
