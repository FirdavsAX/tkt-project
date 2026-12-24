import { idempotencyHeadersSchema } from '@exam-prep/contracts/common'
import {
  importBatchSchema,
  importCheckSchema,
  importRowsSchema,
  importSaveSchema,
  startImportSchema,
} from '@exam-prep/contracts/question-import'
import { currentUser } from '../../../core/guards'
import { runOnce } from '../../../core/idempotency'
import { apiRoute } from '../../../core/route'
import { createRouter } from '../../../module'
import { idParams, jsonBody, jsonResponse, readRules, writeRules } from '../api/shared'
import { checkRows, saveRows, startImport } from './data'

export const importRoutes = createRouter()

importRoutes.openapi(
  apiRoute(readRules, {
    method: 'post',
    path: '/imports/check',
    request: { body: jsonBody(importRowsSchema) },
    responses: { 200: jsonResponse('What is wrong with each row', importCheckSchema) },
  }),
  async (c) => c.json({ rows: await checkRows(c.var.db, c.req.valid('json')) }, 200),
)

importRoutes.openapi(
  apiRoute(writeRules, {
    method: 'post',
    path: '/imports',
    request: { headers: idempotencyHeadersSchema, body: jsonBody(startImportSchema) },
    responses: { 201: jsonResponse('The import that takes the rows', importBatchSchema) },
  }),
  async (c) => {
    const { status, body } = await runOnce(c, 'question_bank.start_import', async (tx) => ({
      status: 201,
      body: await startImport(tx, c.req.valid('json'), currentUser(c).id),
    }))
    return c.json(body, status)
  },
)

importRoutes.openapi(
  apiRoute(writeRules, {
    method: 'post',
    path: '/imports/{id}/rows',
    request: {
      params: idParams,
      headers: idempotencyHeadersSchema,
      body: jsonBody(importRowsSchema),
    },
    responses: { 200: jsonResponse('What was saved and what was not', importSaveSchema) },
  }),
  async (c) => {
    const { id } = c.req.valid('param')
    const { status, body } = await runOnce(c, 'question_bank.import_rows', async (tx) => ({
      status: 200,
      body: await saveRows(tx, id, c.req.valid('json'), currentUser(c).id),
    }))
    return c.json(body, status)
  },
)
