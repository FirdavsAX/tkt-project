import { idempotencyHeadersSchema } from '@exam-prep/contracts/common'
import {
  createQuestionSchema,
  createQuestionSetSchema,
  questionDetailSchema,
  questionListQuerySchema,
  questionListSchema,
  questionSetSchema,
  updateQuestionSchema,
  updateQuestionSetSchema,
} from '@exam-prep/contracts/question-bank'
import { currentUser } from '../../../core/guards'
import { runOnce } from '../../../core/idempotency'
import { apiRoute } from '../../../core/route'
import { createRouter } from '../../../module'
import { getQuestion, getSet, listQuestions } from '../data/read'
import { createQuestions, createSet, updateQuestion, updateSet } from '../data/write'
import { idParams, jsonBody, jsonResponse, readRules, writeRules } from './shared'

export const questionRoutes = createRouter()

questionRoutes.openapi(
  apiRoute(readRules, {
    method: 'get',
    path: '/questions',
    request: { query: questionListQuerySchema },
    responses: { 200: jsonResponse('Questions that match', questionListSchema) },
  }),
  async (c) => c.json(await listQuestions(c.var.db, c.req.valid('query')), 200),
)

questionRoutes.openapi(
  apiRoute(readRules, {
    method: 'get',
    path: '/questions/{id}',
    request: { params: idParams },
    responses: { 200: jsonResponse('The question and its versions', questionDetailSchema) },
  }),
  async (c) => c.json(await getQuestion(c.var.db, c.req.valid('param').id), 200),
)

questionRoutes.openapi(
  apiRoute(writeRules, {
    method: 'post',
    path: '/questions',
    request: { headers: idempotencyHeadersSchema, body: jsonBody(createQuestionSchema) },
    responses: { 201: jsonResponse('The new multiple choice draft', questionDetailSchema) },
  }),
  async (c) => {
    const { moduleId, ...content } = c.req.valid('json')
    const { status, body } = await runOnce(c, 'question_bank.create_question', async (tx) => {
      const userId = currentUser(c).id
      const [id = ''] = await createQuestions(tx, moduleId, [content], { userId })
      return { status: 201, body: await getQuestion(tx, id) }
    })
    return c.json(body, status)
  },
)

questionRoutes.openapi(
  apiRoute(writeRules, {
    method: 'put',
    path: '/questions/{id}',
    request: { params: idParams, body: jsonBody(updateQuestionSchema) },
    responses: { 200: jsonResponse('The question with its draft', questionDetailSchema) },
  }),
  async (c) => {
    const { id } = c.req.valid('param')
    const question = await c.var.db.transaction(async (tx) => {
      await updateQuestion(tx, id, c.req.valid('json'), currentUser(c).id)
      return getQuestion(tx, id)
    })
    return c.json(question, 200)
  },
)

questionRoutes.openapi(
  apiRoute(readRules, {
    method: 'get',
    path: '/sets/{id}',
    request: { params: idParams },
    responses: { 200: jsonResponse('The matching set', questionSetSchema) },
  }),
  async (c) => c.json(await getSet(c.var.db, c.req.valid('param').id), 200),
)

questionRoutes.openapi(
  apiRoute(writeRules, {
    method: 'post',
    path: '/sets',
    request: { headers: idempotencyHeadersSchema, body: jsonBody(createQuestionSetSchema) },
    responses: { 201: jsonResponse('The new matching set of drafts', questionSetSchema) },
  }),
  async (c) => {
    const { status, body } = await runOnce(c, 'question_bank.create_set', async (tx) => {
      const id = await createSet(tx, c.req.valid('json'), { userId: currentUser(c).id })
      return { status: 201, body: await getSet(tx, id) }
    })
    return c.json(body, status)
  },
)

questionRoutes.openapi(
  apiRoute(writeRules, {
    method: 'put',
    path: '/sets/{id}',
    request: { params: idParams, body: jsonBody(updateQuestionSetSchema) },
    responses: { 200: jsonResponse('The set with its drafts', questionSetSchema) },
  }),
  async (c) => {
    const { id } = c.req.valid('param')
    const set = await c.var.db.transaction(async (tx) => {
      await updateSet(tx, id, c.req.valid('json'), currentUser(c).id)
      return getSet(tx, id)
    })
    return c.json(set, 200)
  },
)
