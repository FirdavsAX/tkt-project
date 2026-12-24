import {
  deviceListSchema,
  sessionListSchema,
  updateProfileSchema,
  userSchema,
} from '@exam-prep/contracts/identity'
import { z } from '@hono/zod-openapi'
import { currentUser } from '../../../core/guards'
import { apiRoute } from '../../../core/route'
import { createRouter } from '../../../module'
import { changeLanguage, deleteAccount, readOwnDevices, readProfile } from '../accounts'
import { closeSession, listSessions } from '../sessions'
import { clearCookie, refreshCookie } from './cookies'

/** What users see and change in their own account. */
export const accountRoutes = createRouter()

const signedIn = { auth: 'user', checkSession: true } as const

accountRoutes.openapi(
  apiRoute(signedIn, {
    method: 'get',
    path: '/me',
    responses: {
      200: {
        description: 'The signed-in user',
        content: { 'application/json': { schema: userSchema } },
      },
    },
  }),
  async (c) => c.json(await readProfile(c.var.db, currentUser(c).id), 200),
)

accountRoutes.openapi(
  apiRoute(signedIn, {
    method: 'patch',
    path: '/me',
    request: {
      body: { required: true, content: { 'application/json': { schema: updateProfileSchema } } },
    },
    responses: {
      200: {
        description: 'The changed user',
        content: { 'application/json': { schema: userSchema } },
      },
    },
  }),
  async (c) => {
    const { language } = c.req.valid('json')
    return c.json(await changeLanguage(c.var.db, currentUser(c).id, language), 200)
  },
)

accountRoutes.openapi(
  apiRoute(signedIn, {
    method: 'delete',
    path: '/me',
    responses: {
      204: { description: 'The name and the Telegram ID are erased, every session is over' },
    },
  }),
  async (c) => {
    await deleteAccount(c.var.db, currentUser(c).id)
    clearCookie(c, refreshCookie)
    return c.body(null, 204)
  },
)

accountRoutes.openapi(
  apiRoute(signedIn, {
    method: 'get',
    path: '/devices',
    responses: {
      200: {
        description: 'The registered devices and what the limits still allow',
        content: { 'application/json': { schema: deviceListSchema } },
      },
    },
  }),
  async (c) => c.json(await readOwnDevices(c.var.db, currentUser(c).id), 200),
)

accountRoutes.openapi(
  apiRoute(signedIn, {
    method: 'get',
    path: '/sessions',
    responses: {
      200: {
        description: 'Active and paused sessions, the last used first',
        content: { 'application/json': { schema: sessionListSchema } },
      },
    },
  }),
  async (c) => c.json(await listSessions(c.var.db, currentUser(c)), 200),
)

accountRoutes.openapi(
  apiRoute(signedIn, {
    method: 'delete',
    path: '/sessions/{sessionId}',
    request: { params: z.object({ sessionId: z.uuid() }) },
    responses: { 204: { description: 'The session is over' } },
  }),
  async (c) => {
    await closeSession(c.var.db, currentUser(c).id, c.req.valid('param').sessionId)
    return c.body(null, 204)
  },
)
