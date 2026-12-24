import {
  accountDetailsSchema,
  accountListSchema,
  accountQuerySchema,
  changeRoleSchema,
  resetDeviceLimitSchema,
} from '@exam-prep/contracts/identity'
import { z } from '@hono/zod-openapi'
import { currentUser } from '../../../core/guards'
import { apiRoute } from '../../../core/route'
import { createRouter } from '../../../module'
import { grantRole, listAccounts, readAccount, resetDeviceLimit, revokeRole } from '../accounts'

/** What an admin sees and changes in other accounts. */
export const userRoutes = createRouter()

const adminOnly = { auth: ['admin'], checkSession: true } as const
const params = z.object({ userId: z.uuid() })
const details = {
  description: 'The user as it is now',
  content: { 'application/json': { schema: accountDetailsSchema } },
}

userRoutes.openapi(
  apiRoute(adminOnly, {
    method: 'get',
    path: '/users',
    request: { query: accountQuerySchema },
    responses: {
      200: {
        description: 'Users, the newest first',
        content: { 'application/json': { schema: accountListSchema } },
      },
    },
  }),
  async (c) => c.json(await listAccounts(c.var.db, c.req.valid('query')), 200),
)

userRoutes.openapi(
  apiRoute(adminOnly, {
    method: 'get',
    path: '/users/{userId}',
    request: { params },
    responses: { 200: details },
  }),
  async (c) => c.json(await readAccount(c.var.db, c.req.valid('param').userId), 200),
)

for (const [action, change] of [
  ['grant', grantRole],
  ['revoke', revokeRole],
] as const) {
  userRoutes.openapi(
    apiRoute(adminOnly, {
      method: 'post',
      path: `/users/{userId}/roles/${action}`,
      request: {
        params,
        body: { required: true, content: { 'application/json': { schema: changeRoleSchema } } },
      },
      responses: { 200: details },
    }),
    async (c) => {
      const { userId } = c.req.valid('param')
      await change(c.var.db, { actorId: currentUser(c).id, userId, ...c.req.valid('json') })
      return c.json(await readAccount(c.var.db, userId), 200)
    },
  )
}

userRoutes.openapi(
  apiRoute(adminOnly, {
    method: 'post',
    path: '/users/{userId}/device-limit/reset',
    request: {
      params,
      body: { required: true, content: { 'application/json': { schema: resetDeviceLimitSchema } } },
    },
    responses: { 200: details },
  }),
  async (c) => {
    const { userId } = c.req.valid('param')
    const { reason } = c.req.valid('json')
    await resetDeviceLimit(c.var.db, { actorId: currentUser(c).id, userId, reason })
    return c.json(await readAccount(c.var.db, userId), 200)
  },
)
