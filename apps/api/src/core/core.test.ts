import { errorResponseSchema, idempotencyHeadersSchema } from '@exam-prep/contracts/common'
import { z } from '@hono/zod-openapi'
import { eq } from 'drizzle-orm'
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { schema } from '../db'
import { createTestDatabase, type TestDatabase } from '../db/testing'
import type { Env } from '../env'
import { type ApiModule, createRouter } from '../module'
import { AppError } from './errors'
import { currentUser, requireModuleAccess, requireOwner } from './guards'
import { deleteExpiredKeys, runOnce } from './idempotency'
import { afterResponse, notify } from './request'
import { apiRoute, type RouteRules } from './route'
import { type CoreServices, type CurrentUser, defaultServices } from './services'
import { createTestApp, createTestUser } from './testing'

const moduleId = '00000000-0000-4000-8000-000000000001'
const done = { 204: { description: 'Done' } }
const routes = createRouter()
const work = vi.fn(async () => {})

function guarded(path: string, rules: RouteRules) {
  routes.openapi(apiRoute(rules, { method: 'get', path, responses: done }), (c) =>
    c.body(null, 204),
  )
}
guarded('/public', { auth: 'public' })
guarded('/user', { auth: 'user' })
guarded('/staff', { auth: ['methodist', 'admin'] })
guarded('/strict', { auth: 'user', strictLimit: true, checkSession: true })

routes.openapi(
  apiRoute({ auth: 'user' }, { method: 'get', path: '/paid', responses: done }),
  async (c) => {
    await requireModuleAccess(c, moduleId)
    return c.body(null, 204)
  },
)
routes.openapi(
  apiRoute(
    { auth: 'user' },
    {
      method: 'get',
      path: '/owned/{ownerId}',
      request: { params: z.object({ ownerId: z.uuid() }) },
      responses: done,
    },
  ),
  (c) => {
    requireOwner(c, c.req.valid('param').ownerId)
    return c.body(null, 204)
  },
)
routes.openapi(
  apiRoute(
    { auth: 'user' },
    {
      method: 'post',
      path: '/rename',
      request: {
        headers: idempotencyHeadersSchema,
        body: {
          required: true,
          content: { 'application/json': { schema: z.object({ name: z.string() }) } },
        },
      },
      responses: {
        201: {
          description: 'Renamed',
          content: { 'application/json': { schema: z.object({ id: z.string() }) } },
        },
      },
    },
  ),
  async (c) => {
    const { name } = c.req.valid('json')
    const result = await runOnce(c, 'sample.rename', async (tx) => {
      await tx
        .update(schema.users)
        .set({ displayName: name })
        .where(eq(schema.users.id, currentUser(c).id))
      await work()
      notify(c, { userId: currentUser(c).id, template: 'renamed' })
      return { status: 201, body: { id: crypto.randomUUID() } }
    })
    return c.json(result.body, result.status)
  },
)
routes.openapi(
  apiRoute({ auth: 'public' }, { method: 'get', path: '/crash', responses: done }),
  async (c) => {
    afterResponse(c, work)
    await c.var.db.insert(schema.users).values({ id: student.id })
    return c.body(null, 204)
  },
)

const sample: ApiModule = { name: 'sample', routes, jobs: [] }
let db: TestDatabase
let student: CurrentUser

beforeAll(async () => {
  db = await createTestDatabase()
})
beforeEach(async () => {
  student = await createTestUser(db, 'student')
  work.mockReset()
})
afterEach(() => {
  vi.restoreAllMocks()
})

const createSample = (services: Partial<CoreServices> = {}) =>
  createTestApp({ db, modules: [sample], services })

async function errorCode(response: Response) {
  return errorResponseSchema.parse(await response.json()).error.code
}

test('only a signed-in user passes, except on public endpoints', async () => {
  const { request } = createSample()
  expect((await request('/v1/sample/public')).status).toBe(204)
  expect((await request('/v1/sample/user', { user: student })).status).toBe(204)
  const refused = await request('/v1/sample/user')
  expect(refused.status).toBe(401)
  expect(await errorCode(refused)).toBe('unauthenticated')
})

test('a role list lets in any of its roles and refuses the others', async () => {
  const { request } = createSample()
  const methodist = await createTestUser(db, 'methodist')
  expect((await request('/v1/sample/staff', { user: methodist })).status).toBe(204)
  for (const user of [student, await createTestUser(db)]) {
    const refused = await request('/v1/sample/staff', { user })
    expect(refused.status).toBe(403)
    expect(await errorCode(refused)).toBe('forbidden')
  }
})

test("another user's row looks missing", async () => {
  const { request } = createSample()
  const path = `/v1/sample/owned/${student.id}`
  expect((await request(path, { user: student })).status).toBe(204)
  const refused = await request(path, { user: await createTestUser(db, 'student') })
  expect(refused.status).toBe(404)
  expect(await errorCode(refused)).toBe('not_found')
})

test('paid content is closed by default and opens through the access policy', async () => {
  const refused = await createSample().request('/v1/sample/paid', { user: student })
  expect(refused.status).toBe(403)
  expect(await errorCode(refused)).toBe('access_required')

  const access = {
    openModuleIds: async (_: unknown, userId: string) =>
      new Set(userId === student.id ? [moduleId] : []),
  }
  const { request } = createSample({ access })
  expect((await request('/v1/sample/paid', { user: student })).status).toBe(204)
})

test('a module replaces a default service', async () => {
  const access = { openModuleIds: async () => new Set([moduleId]) }
  const { request } = createTestApp({ db, modules: [{ ...sample, services: { access } }] })
  expect((await request('/v1/sample/paid', { user: student })).status).toBe(204)
})

test('nobody is signed in by default', async () => {
  const { request } = createSample({ authenticate: defaultServices.authenticate })
  expect((await request('/v1/sample/user', { user: student })).status).toBe(401)
})

test('an endpoint can ask for a session check', async () => {
  const authenticate = vi.fn(async () => student)
  const { request } = createSample({ authenticate })
  await request('/v1/sample/user')
  await request('/v1/sample/strict')
  expect(authenticate.mock.calls.map((call) => (call as unknown[])[1])).toEqual([
    { checkSession: false },
    { checkSession: true },
  ])
})

test('limits count per address, per user and per strict endpoint', async () => {
  const keys: string[] = []
  const { request } = createSample({
    checkRateLimit: async (_, kind, key) => {
      keys.push(`${kind} ${key}`)
      return kind !== 'strict'
    },
  })
  await request('/v1/sample/public', { headers: { 'cf-connecting-ip': '192.0.2.1' } })
  const refused = await request('/v1/sample/strict', { user: student })
  expect(keys).toEqual([
    'public GET /v1/sample/public:192.0.2.1',
    `user ${student.id}`,
    `strict GET /v1/sample/strict:${student.id}`,
  ])
  expect(refused.status).toBe(429)
  expect(refused.headers.get('retry-after')).toBe('60')
  expect(await errorCode(refused)).toBe('rate_limited')
})

test('the default limiter uses the matching binding', async () => {
  const limit = vi.fn(async () => ({ success: false }))
  const env = { STRICT_RATE_LIMIT: { limit } } as unknown as Env
  expect(await defaultServices.checkRateLimit(env, 'strict', 'key')).toBe(false)
  expect(limit).toHaveBeenCalledWith({ key: 'key' })
})

test('every kind of failure has the shared shape', async () => {
  const { request, app } = createSample()
  const headers = { 'idempotency-key': 'shape' }
  const invalid = await request('/v1/sample/rename', { user: student, headers, json: {} })
  expect([invalid.status, await errorCode(invalid)]).toEqual([400, 'invalid_request'])

  const malformed = await app.request('/v1/sample/rename', {
    method: 'POST',
    headers: {
      ...headers,
      'content-type': 'application/json',
      'x-test-user': JSON.stringify(student),
    },
    body: '{',
  })
  expect([malformed.status, await errorCode(malformed)]).toEqual([400, 'invalid_request'])
})

test('an unexpected failure hides its details and does not log query values', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const response = await createSample().request('/v1/sample/crash')
  expect(response.status).toBe(500)
  expect(await response.json()).toEqual({
    error: { code: 'internal_error', message: 'Internal error' },
  })
  expect(log).toHaveBeenCalledOnce()
  expect(log).toHaveBeenCalledWith('Request failed:', expect.objectContaining({ code: '23505' }))
  expect(JSON.stringify(log.mock.calls)).not.toContain(student.id)
  expect(work).not.toHaveBeenCalled()
})

const rename = (name: string, key?: string, user = student) => ({
  user,
  json: { name },
  ...(key && { headers: { 'idempotency-key': key } }),
})

test('a repeated request returns the first response without working again', async () => {
  const send = vi.fn(async () => {})
  const { request } = createSample({ messages: { send } })
  const [first, second] = await Promise.all([
    request('/v1/sample/rename', rename('A', 'one')),
    request('/v1/sample/rename', rename('A', 'one')),
  ])
  expect([first.status, second.status]).toEqual([201, 201])
  expect(await second.json()).toEqual(await first.json())
  expect(work).toHaveBeenCalledOnce()
  expect(send).toHaveBeenCalledOnce()
})

test('a key is required, belongs to one user and cannot serve a different request', async () => {
  const { request } = createSample()
  expect((await request('/v1/sample/rename', rename('A'))).status).toBe(400)
  expect((await request('/v1/sample/rename', rename('A', 'two'))).status).toBe(201)

  const reused = await request('/v1/sample/rename', rename('B', 'two'))
  expect([reused.status, await errorCode(reused)]).toEqual([422, 'idempotency_key_reused'])

  const other = await createTestUser(db, 'student')
  expect((await request('/v1/sample/rename', rename('A', 'two', other))).status).toBe(201)
  expect(work).toHaveBeenCalledTimes(2)
})

test('failed work saves nothing and can be retried with the same key', async () => {
  const { request } = createSample()
  work.mockRejectedValueOnce(new AppError(409, 'sample_conflict', 'Conflict'))
  const failed = await request('/v1/sample/rename', rename('Lost', 'three'))
  expect([failed.status, await errorCode(failed)]).toEqual([409, 'sample_conflict'])
  const [user] = await db.select().from(schema.users).where(eq(schema.users.id, student.id))
  expect(user?.displayName).toBeNull()
  expect((await request('/v1/sample/rename', rename('Lost', 'three'))).status).toBe(201)
})

test('an expired key can be used again and is cleaned up', async () => {
  const { request } = createSample()
  const keys = schema.idempotencyKeys
  const own = eq(keys.userId, student.id)
  const expire = () =>
    db
      .update(keys)
      .set({ expiresAt: new Date(0) })
      .where(own)

  await request('/v1/sample/rename', rename('A', 'four'))
  await expire()
  expect((await request('/v1/sample/rename', rename('B', 'four'))).status).toBe(201)
  expect(work).toHaveBeenCalledTimes(2)

  await request('/v1/sample/rename', rename('A', 'five'))
  await db
    .update(keys)
    .set({ expiresAt: new Date(0) })
    .where(eq(keys.key, 'four'))
  await deleteExpiredKeys(db)
  expect((await db.select().from(keys).where(own)).map((row) => row.key)).toEqual(['five'])
})

test('a message that cannot be sent does not fail the request', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const send = vi.fn(async () => {
    throw new Error('Telegram is down')
  })
  const { request } = createSample({ messages: { send } })
  const response = await request('/v1/sample/rename', rename('A', 'six'))
  expect(response.status).toBe(201)
  expect(send).toHaveBeenCalledOnce()
  expect(log).toHaveBeenCalledOnce()
})

test('the connection closes after the background work, also when the request fails', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const steps: string[] = []
  const { request } = createSample({
    openDatabase: () => ({
      db,
      close: async () => {
        steps.push('close')
      },
    }),
    messages: {
      send: async () => {
        steps.push('send')
      },
    },
  })
  await request('/v1/sample/rename', rename('A', 'seven'))
  await request('/v1/sample/crash')
  expect(steps).toEqual(['send', 'close', 'close'])
})
