import { idempotencyHeadersSchema } from '@exam-prep/contracts/common'
import {
  affectedQuestionsSchema,
  editQuestionsSchema,
  groupQuestionsSchema,
  moveQuestionsSchema,
  publishResultSchema,
  questionIdsSchema,
  tagQuestionsSchema,
} from '@exam-prep/contracts/question-bank'
import type { z } from '@hono/zod-openapi'
import type { Database } from '../../../core/database'
import { currentUser } from '../../../core/guards'
import { runOnce } from '../../../core/idempotency'
import { apiRoute } from '../../../core/route'
import { createRouter } from '../../../module'
import {
  archiveQuestions,
  copyQuestions,
  groupQuestions,
  moveQuestions,
  publishQuestions,
  restoreQuestions,
  tagQuestions,
} from '../data/bulk'
import { editQuestions } from '../data/write'
import { jsonBody, jsonResponse, writeRules } from './shared'

export const bulkRoutes = createRouter()

/** An action on whole sets that is safe to repeat. */
function bulkAction<T extends z.ZodType>(
  name: string,
  description: string,
  schema: T,
  run: (tx: Database, input: z.output<T>, userId: string) => Promise<string[]>,
) {
  bulkRoutes.openapi(
    apiRoute(writeRules, {
      method: 'post',
      path: `/questions/${name}`,
      request: { body: jsonBody(schema) },
      responses: { 200: jsonResponse(description, affectedQuestionsSchema) },
    }),
    async (c) => {
      const input = c.req.valid('json' as never) as z.output<T>
      const userId = currentUser(c).id
      const questionIds = await c.var.db.transaction((tx) => run(tx, input, userId))
      return c.json({ questionIds }, 200)
    },
  )
}

bulkAction('edit', 'The questions with changed drafts', editQuestionsSchema, editQuestions)
bulkAction('move', 'The questions now in the module', moveQuestionsSchema, moveQuestions)
bulkAction('group', 'The regrouped questions', groupQuestionsSchema, (tx, input) =>
  groupQuestions(tx, input.questionIds, input.collectionId),
)
bulkAction('tag', 'The tagged questions', tagQuestionsSchema, tagQuestions)
bulkAction('archive', 'The archived questions', questionIdsSchema, (tx, input, userId) =>
  archiveQuestions(tx, input.questionIds, userId),
)
bulkAction('restore', 'The restored questions', questionIdsSchema, (tx, input, userId) =>
  restoreQuestions(tx, input.questionIds, userId),
)

bulkRoutes.openapi(
  apiRoute(writeRules, {
    method: 'post',
    path: '/questions/publish',
    request: { body: jsonBody(questionIdsSchema) },
    responses: { 200: jsonResponse('What was published and what was not', publishResultSchema) },
  }),
  async (c) => {
    const { questionIds } = c.req.valid('json')
    const userId = currentUser(c).id
    const result = await c.var.db.transaction((tx) => publishQuestions(tx, questionIds, userId))
    return c.json(result, 200)
  },
)

bulkRoutes.openapi(
  apiRoute(writeRules, {
    method: 'post',
    path: '/questions/copy',
    request: { headers: idempotencyHeadersSchema, body: jsonBody(questionIdsSchema) },
    responses: { 201: jsonResponse('The new drafts', affectedQuestionsSchema) },
  }),
  async (c) => {
    const { status, body } = await runOnce(c, 'question_bank.copy', async (tx) => {
      const { questionIds } = c.req.valid('json')
      const ids = await copyQuestions(tx, questionIds, currentUser(c).id)
      return { status: 201, body: { questionIds: ids } }
    })
    return c.json(body, status)
  },
)
