import {
  createPromoCodeSchema,
  promoCodeListSchema,
  promoCodeSchema,
  promoRedemptionListSchema,
  updatePromoCodeSchema,
} from '@exam-prep/contracts/commerce-promo'
import { purchaseQuerySchema } from '@exam-prep/contracts/commerce-requests'
import { idempotencyHeadersSchema } from '@exam-prep/contracts/common'
import { z } from '@hono/zod-openapi'
import { currentUser } from '../../../core/guards'
import { runOnce } from '../../../core/idempotency'
import { apiRoute } from '../../../core/route'
import { createRouter } from '../../../module'
import { createPromoCode, listPromoCodes, listRedemptions, updatePromoCode } from '.'

export const promoRoutes = createRouter()

const promoParams = z.object({ promoCodeId: z.uuid() })

promoRoutes.openapi(
  apiRoute(
    { auth: ['admin'] },
    {
      method: 'get',
      path: '/promo-codes',
      responses: {
        200: {
          description: 'Every promo code, newest first',
          content: { 'application/json': { schema: promoCodeListSchema } },
        },
      },
    },
  ),
  async (c) => c.json({ promoCodes: await listPromoCodes(c.var.db) }, 200),
)

promoRoutes.openapi(
  apiRoute(
    { auth: ['admin'], checkSession: true },
    {
      method: 'post',
      path: '/promo-codes',
      request: {
        headers: idempotencyHeadersSchema,
        body: {
          required: true,
          content: { 'application/json': { schema: createPromoCodeSchema } },
        },
      },
      responses: {
        201: {
          description: 'The new promo code',
          content: { 'application/json': { schema: promoCodeSchema } },
        },
      },
    },
  ),
  async (c) => {
    const input = c.req.valid('json')
    const result = await runOnce(c, 'commerce.create_promo_code', async (tx) => ({
      status: 201,
      body: await createPromoCode(tx, currentUser(c).id, input),
    }))
    return c.json(result.body, result.status)
  },
)

promoRoutes.openapi(
  apiRoute(
    { auth: ['admin'], checkSession: true },
    {
      method: 'patch',
      path: '/promo-codes/{promoCodeId}',
      request: {
        params: promoParams,
        body: {
          required: true,
          content: { 'application/json': { schema: updatePromoCodeSchema } },
        },
      },
      responses: {
        200: {
          description: 'The changed promo code. Requests already made keep their amounts',
          content: { 'application/json': { schema: promoCodeSchema } },
        },
      },
    },
  ),
  async (c) => {
    const { promoCodeId } = c.req.valid('param')
    const change = c.req.valid('json')
    return c.json(await updatePromoCode(c.var.db, currentUser(c).id, promoCodeId, change), 200)
  },
)

promoRoutes.openapi(
  apiRoute(
    { auth: ['admin'] },
    {
      method: 'get',
      path: '/promo-codes/{promoCodeId}/redemptions',
      request: {
        params: promoParams,
        query: purchaseQuerySchema.pick({ limit: true, offset: true }),
      },
      responses: {
        200: {
          description: 'Every use of the code, returned ones included',
          content: { 'application/json': { schema: promoRedemptionListSchema } },
        },
      },
    },
  ),
  async (c) => {
    const { promoCodeId } = c.req.valid('param')
    return c.json(await listRedemptions(c.var.db, promoCodeId, c.req.valid('query')), 200)
  },
)
