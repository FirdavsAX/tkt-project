import {
  accessGrantListSchema,
  accessGrantSchema,
  createGrantSchema,
  openModulesSchema,
  revokeGrantSchema,
} from '@exam-prep/contracts/commerce-access'
import { idempotencyHeadersSchema } from '@exam-prep/contracts/common'
import { z } from '@hono/zod-openapi'
import { currentUser } from '../../../core/guards'
import { runOnce } from '../../../core/idempotency'
import { apiRoute } from '../../../core/route'
import { createRouter } from '../../../module'
import { announceAccess, grantByAdmin, listGrants, revokeAccess } from '.'

export const accessRoutes = createRouter()

accessRoutes.openapi(
  apiRoute(
    { auth: 'user' },
    {
      method: 'get',
      path: '/access',
      responses: {
        200: {
          description: 'The modules whose paid content the signed-in user may open',
          content: { 'application/json': { schema: openModulesSchema } },
        },
      },
    },
  ),
  async (c) => {
    const open = await c.var.services.access.openModuleIds(c.var.db, currentUser(c).id)
    return c.json({ moduleIds: [...open] }, 200)
  },
)

accessRoutes.openapi(
  apiRoute(
    { auth: ['admin'] },
    {
      method: 'get',
      path: '/grants',
      request: { query: z.object({ userId: z.uuid() }) },
      responses: {
        200: {
          description: "The user's grants, revoked ones included, newest first",
          content: { 'application/json': { schema: accessGrantListSchema } },
        },
      },
    },
  ),
  async (c) => c.json({ grants: await listGrants(c.var.db, c.req.valid('query').userId) }, 200),
)

accessRoutes.openapi(
  apiRoute(
    { auth: ['admin'], checkSession: true },
    {
      method: 'post',
      path: '/grants',
      request: {
        headers: idempotencyHeadersSchema,
        body: { required: true, content: { 'application/json': { schema: createGrantSchema } } },
      },
      responses: {
        201: {
          description: 'Access is open',
          content: { 'application/json': { schema: accessGrantSchema } },
        },
      },
    },
  ),
  async (c) => {
    const input = c.req.valid('json')
    const result = await runOnce(c, 'commerce.grant_access', async (tx) => {
      const grant = await grantByAdmin(tx, currentUser(c).id, input)
      announceAccess(c, grant)
      return { status: 201, body: grant }
    })
    return c.json(result.body, result.status)
  },
)

accessRoutes.openapi(
  apiRoute(
    { auth: ['admin'], checkSession: true },
    {
      method: 'post',
      path: '/grants/{grantId}/revoke',
      request: {
        params: z.object({ grantId: z.uuid() }),
        body: { required: true, content: { 'application/json': { schema: revokeGrantSchema } } },
      },
      responses: {
        200: {
          description: 'The revoked grant. Its record and the progress of the user stay',
          content: { 'application/json': { schema: accessGrantSchema } },
        },
      },
    },
  ),
  async (c) => {
    const { grantId } = c.req.valid('param')
    const { reason } = c.req.valid('json')
    return c.json(await revokeAccess(c.var.db, currentUser(c).id, grantId, reason), 200)
  },
)
