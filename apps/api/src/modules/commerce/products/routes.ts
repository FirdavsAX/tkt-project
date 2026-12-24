import {
  createProductSchema,
  productListSchema,
  productSchema,
  updateProductSchema,
} from '@exam-prep/contracts/commerce-products'
import { idempotencyHeadersSchema } from '@exam-prep/contracts/common'
import { z } from '@hono/zod-openapi'
import { currentUser } from '../../../core/guards'
import { runOnce } from '../../../core/idempotency'
import { apiRoute } from '../../../core/route'
import { createRouter } from '../../../module'
import { createProduct, listProducts, updateProduct } from '.'

export const productRoutes = createRouter()

productRoutes.openapi(
  apiRoute(
    { auth: ['admin'] },
    {
      method: 'get',
      path: '/products',
      responses: {
        200: {
          description: 'Every product, inactive ones included',
          content: { 'application/json': { schema: productListSchema } },
        },
      },
    },
  ),
  async (c) => c.json({ products: await listProducts(c.var.db) }, 200),
)

productRoutes.openapi(
  apiRoute(
    { auth: ['admin'], checkSession: true },
    {
      method: 'post',
      path: '/products',
      request: {
        headers: idempotencyHeadersSchema,
        body: { required: true, content: { 'application/json': { schema: createProductSchema } } },
      },
      responses: {
        201: {
          description: 'The new product',
          content: { 'application/json': { schema: productSchema } },
        },
      },
    },
  ),
  async (c) => {
    const input = c.req.valid('json')
    const result = await runOnce(c, 'commerce.create_product', async (tx) => ({
      status: 201,
      body: await createProduct(tx, currentUser(c).id, input),
    }))
    return c.json(result.body, result.status)
  },
)

productRoutes.openapi(
  apiRoute(
    { auth: ['admin'], checkSession: true },
    {
      method: 'patch',
      path: '/products/{productId}',
      request: {
        params: z.object({ productId: z.uuid() }),
        body: { required: true, content: { 'application/json': { schema: updateProductSchema } } },
      },
      responses: {
        200: {
          description: 'The changed product. Existing grants keep their modules',
          content: { 'application/json': { schema: productSchema } },
        },
      },
    },
  ),
  async (c) => {
    const { productId } = c.req.valid('param')
    const change = c.req.valid('json')
    return c.json(await updateProduct(c.var.db, currentUser(c).id, productId, change), 200)
  },
)
