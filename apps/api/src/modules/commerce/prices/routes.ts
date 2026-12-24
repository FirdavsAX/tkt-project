import {
  currentPriceSchema,
  offerListSchema,
  priceListSchema,
  salesQuerySchema,
  salesSettingsSchema,
  setPriceSchema,
} from '@exam-prep/contracts/commerce-prices'
import { z } from '@hono/zod-openapi'
import { currentUser } from '../../../core/guards'
import { apiRoute } from '../../../core/route'
import { createRouter } from '../../../module'
import { listOffers, listPrices, setPrice } from '.'
import { isSalesOpen, readSalesSettings, saveSalesSettings } from './settings'

export const priceRoutes = createRouter()

priceRoutes.openapi(
  apiRoute(
    { auth: 'user' },
    {
      method: 'get',
      path: '/offers',
      request: { query: salesQuerySchema },
      responses: {
        200: {
          description: 'Products a student can buy. Empty where sales are switched off',
          content: { 'application/json': { schema: offerListSchema } },
        },
      },
    },
  ),
  async (c) => {
    const { db } = c.var
    const salesOpen = isSalesOpen(await readSalesSettings(db), c.req.valid('query').channel)
    return c.json({ salesOpen, offers: salesOpen ? await listOffers(db) : [] }, 200)
  },
)

priceRoutes.openapi(
  apiRoute(
    { auth: ['admin'] },
    {
      method: 'get',
      path: '/prices',
      responses: {
        200: {
          description: 'Current and past prices of every product, newest first',
          content: { 'application/json': { schema: priceListSchema } },
        },
      },
    },
  ),
  async (c) => c.json({ prices: await listPrices(c.var.db) }, 200),
)

priceRoutes.openapi(
  apiRoute(
    { auth: ['admin'], checkSession: true },
    {
      method: 'put',
      path: '/products/{productId}/price',
      request: {
        params: z.object({ productId: z.uuid() }),
        body: { required: true, content: { 'application/json': { schema: setPriceSchema } } },
      },
      responses: {
        200: {
          description: 'The price for new requests. Null when the product is off sale',
          content: { 'application/json': { schema: currentPriceSchema } },
        },
      },
    },
  ),
  async (c) => {
    const { productId } = c.req.valid('param')
    const { amount } = c.req.valid('json')
    const price = await setPrice(c.var.db, currentUser(c).id, productId, amount)
    return c.json({ price }, 200)
  },
)

const settingsResponse = {
  200: {
    description: 'The sales switches and the payment texts',
    content: { 'application/json': { schema: salesSettingsSchema } },
  },
}

priceRoutes.openapi(
  apiRoute(
    { auth: ['admin'] },
    { method: 'get', path: '/sales-settings', responses: settingsResponse },
  ),
  async (c) => c.json(await readSalesSettings(c.var.db), 200),
)

priceRoutes.openapi(
  apiRoute(
    { auth: ['admin'], checkSession: true },
    {
      method: 'put',
      path: '/sales-settings',
      request: {
        body: { required: true, content: { 'application/json': { schema: salesSettingsSchema } } },
      },
      responses: settingsResponse,
    },
  ),
  async (c) =>
    c.json(await saveSalesSettings(c.var.db, currentUser(c).id, c.req.valid('json')), 200),
)
