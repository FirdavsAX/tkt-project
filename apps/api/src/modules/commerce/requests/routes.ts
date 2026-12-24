import { salesQuerySchema } from '@exam-prep/contracts/commerce-prices'
import {
  createPurchaseSchema,
  ownPurchasesSchema,
  purchaseQuerySchema,
  purchaseRequestSchema,
  quoteSchema,
  rejectPurchaseSchema,
  staffPurchaseListSchema,
  staffPurchaseSchema,
} from '@exam-prep/contracts/commerce-requests'
import { idempotencyHeadersSchema } from '@exam-prep/contracts/common'
import { z } from '@hono/zod-openapi'
import { currentUser } from '../../../core/guards'
import { runOnce } from '../../../core/idempotency'
import { afterResponse } from '../../../core/request'
import { apiRoute } from '../../../core/route'
import { createRouter } from '../../../module'
import { recordEvent } from '../../operations/events'
import { announceAccess } from '../access'
import {
  cancelRequest,
  confirmRequest,
  createRequest,
  listOwnRequests,
  listRequests,
  quotePurchase,
  rejectRequest,
} from '.'

export const requestRoutes = createRouter()

const requestParams = z.object({ requestId: z.uuid() })
const purchaseBody = {
  required: true,
  content: { 'application/json': { schema: createPurchaseSchema } },
}

requestRoutes.openapi(
  apiRoute(
    { auth: 'user', strictLimit: true },
    {
      method: 'post',
      path: '/quotes',
      request: { query: salesQuerySchema, body: purchaseBody },
      responses: {
        200: {
          description: 'What the product costs now. Nothing is reserved',
          content: { 'application/json': { schema: quoteSchema } },
        },
      },
    },
  ),
  async (c) => {
    const { channel } = c.req.valid('query')
    const quote = await quotePurchase(c.var.db, currentUser(c).id, channel, c.req.valid('json'))
    return c.json(quote, 200)
  },
)

requestRoutes.openapi(
  apiRoute(
    { auth: 'user', strictLimit: true },
    {
      method: 'post',
      path: '/requests',
      request: {
        headers: idempotencyHeadersSchema,
        query: salesQuerySchema,
        body: purchaseBody,
      },
      responses: {
        201: {
          description: 'The request. Already confirmed when a full discount opened access',
          content: { 'application/json': { schema: purchaseRequestSchema } },
        },
      },
    },
  ),
  async (c) => {
    const { channel } = c.req.valid('query')
    const input = c.req.valid('json')
    const { db } = c.var
    const userId = currentUser(c).id
    const result = await runOnce(c, 'commerce.create_request', async (tx) => {
      const { request, grant } = await createRequest(tx, userId, channel, input)
      const properties = { productId: input.productId }
      afterResponse(c, () => recordEvent(db, { name: 'purchase_requested', userId, properties }))
      if (grant) announceAccess(c, grant)
      return { status: 201, body: request }
    })
    return c.json(result.body, result.status)
  },
)

requestRoutes.openapi(
  apiRoute(
    { auth: 'user' },
    {
      method: 'get',
      path: '/requests/mine',
      request: { query: salesQuerySchema },
      responses: {
        200: {
          description: "The student's requests and how to pay. Empty where sales are switched off",
          content: { 'application/json': { schema: ownPurchasesSchema } },
        },
      },
    },
  ),
  async (c) => {
    const { channel } = c.req.valid('query')
    return c.json(await listOwnRequests(c.var.db, currentUser(c).id, channel), 200)
  },
)

requestRoutes.openapi(
  apiRoute(
    { auth: 'user' },
    {
      method: 'post',
      path: '/requests/{requestId}/cancel',
      request: { params: requestParams },
      responses: { 204: { description: 'The request is closed and its promo code is free again' } },
    },
  ),
  async (c) => {
    await cancelRequest(c.var.db, currentUser(c).id, c.req.valid('param').requestId)
    return c.body(null, 204)
  },
)

requestRoutes.openapi(
  apiRoute(
    { auth: ['admin'] },
    {
      method: 'get',
      path: '/requests',
      request: { query: purchaseQuerySchema },
      responses: {
        200: {
          description: 'Purchase requests, newest first',
          content: { 'application/json': { schema: staffPurchaseListSchema } },
        },
      },
    },
  ),
  async (c) => c.json(await listRequests(c.var.db, c.req.valid('query')), 200),
)

const decidedResponse = {
  200: {
    description: 'The closed request',
    content: { 'application/json': { schema: staffPurchaseSchema } },
  },
}

requestRoutes.openapi(
  apiRoute(
    { auth: ['admin'], checkSession: true },
    {
      method: 'post',
      path: '/requests/{requestId}/confirm',
      request: { params: requestParams },
      responses: decidedResponse,
    },
  ),
  async (c) => {
    const { requestId } = c.req.valid('param')
    const { request, grant } = await confirmRequest(c.var.db, currentUser(c).id, requestId)
    announceAccess(c, grant)
    return c.json(request, 200)
  },
)

requestRoutes.openapi(
  apiRoute(
    { auth: ['admin'], checkSession: true },
    {
      method: 'post',
      path: '/requests/{requestId}/reject',
      request: {
        params: requestParams,
        body: { required: true, content: { 'application/json': { schema: rejectPurchaseSchema } } },
      },
      responses: decidedResponse,
    },
  ),
  async (c) => {
    const { requestId } = c.req.valid('param')
    const { reason } = c.req.valid('json')
    return c.json(await rejectRequest(c.var.db, currentUser(c).id, requestId, reason), 200)
  },
)
