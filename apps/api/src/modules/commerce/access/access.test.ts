import type { AccessGrant } from '@exam-prep/contracts/commerce-access'
import { and, eq } from 'drizzle-orm'
import { beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { requireModuleAccess } from '../../../core/guards'
import { apiRoute } from '../../../core/route'
import type { CurrentUser } from '../../../core/services'
import { createTestApp, createTestUser } from '../../../core/testing'
import { schema } from '../../../db'
import { seed } from '../../../db/seed/seed'
import { createTestDatabase, type TestDatabase } from '../../../db/testing'
import { createRouter } from '../../../module'
import { commerceModule } from '..'
import { updateProduct } from '../products'
import { grantAccess } from '.'

const grantsPath = '/v1/commerce/grants'
const unknownId = '00000000-0000-4000-8000-000000000001'
const send = vi.fn(async () => {})
let db: TestDatabase
let request: ReturnType<typeof createTestApp>['request']
let admin: CurrentUser
let student: CurrentUser
let first: string
let second: string
let productId: string

beforeAll(async () => {
  db = await createTestDatabase()
  await seed(db)
  const modules = await db.select().from(schema.modules).orderBy(schema.modules.position)
  ;[first, second] = modules.map((module) => module.id) as [string, string]
  admin = await createTestUser(db, 'admin')

  const routes = createRouter()
  const responses = { 204: { description: 'Open' } }
  routes.openapi(
    apiRoute({ auth: 'user' }, { method: 'get', path: '/{moduleId}', responses }),
    async (c) => {
      await requireModuleAccess(c, c.req.param('moduleId') ?? '')
      return c.body(null, 204)
    },
  )
  const paid = { name: 'paid', routes, jobs: [] }
  request = createTestApp({
    db,
    modules: [commerceModule, paid],
    services: { messages: { send } },
  }).request
})
beforeEach(async () => {
  send.mockClear()
  student = await createTestUser(db, 'student')
  productId = await newProduct(first)
})

async function newProduct(...moduleIds: string[]) {
  const [product] = await db.insert(schema.products).values({ name: 'Product' }).returning()
  if (!product) throw new Error('The product was not saved')
  if (moduleIds.length > 0) {
    await db
      .insert(schema.productModules)
      .values(moduleIds.map((moduleId) => ({ productId: product.id, moduleId })))
  }
  return product.id
}

const grant = (input: object = {}, key: string = crypto.randomUUID()) =>
  request(grantsPath, {
    user: admin,
    json: { userId: student.id, productId, reason: 'Paid in cash', ...input },
    headers: { 'idempotency-key': key },
  })

async function granted(input?: object) {
  const response = await grant(input)
  expect(response.status).toBe(201)
  return (await response.json()) as AccessGrant
}

const revoke = (id: string, reason = 'Refunded') =>
  request(`${grantsPath}/${id}/revoke`, { user: admin, json: { reason } })

const opens = async (moduleId: string) =>
  (await request(`/v1/paid/${moduleId}`, { user: student })).status === 204

const grantsOf = async (user: CurrentUser) => {
  const response = await request(`${grantsPath}?userId=${user.id}`, { user: admin })
  return ((await response.json()) as { grants: AccessGrant[] }).grants
}

const audit = (id: string) =>
  db.select().from(schema.auditEntries).where(eq(schema.auditEntries.entityId, id))

async function expectRefused(response: Response, status: number, code: string) {
  expect(response.status).toBe(status)
  expect(await response.json()).toMatchObject({ error: { code } })
}

test('only an admin sees, gives or revokes grants', async () => {
  const { id } = await granted()
  const json = { userId: student.id, productId: await newProduct(second), reason: 'Please' }
  const headers = { 'idempotency-key': 'refused' }
  for (const [user, status] of [
    [undefined, 401],
    [student, 403],
    [await createTestUser(db, 'methodist'), 403],
  ] as const) {
    const as = user ? { user } : {}
    expect((await request(`${grantsPath}?userId=${student.id}`, as)).status).toBe(status)
    expect((await request(grantsPath, { ...as, json, headers })).status).toBe(status)
    const revoked = await request(`${grantsPath}/${id}/revoke`, { ...as, json })
    expect(revoked.status).toBe(status)
  }
  expect((await request('/v1/commerce/access')).status).toBe(401)
  expect(await grantsOf(student)).toMatchObject([{ id, status: 'active' }])
})

test('an admin opens access with a reason', async () => {
  expect(await opens(first)).toBe(false)
  const saved = await granted()
  expect(saved).toMatchObject({ source: 'admin', grantedBy: admin.id, moduleIds: [first] })
  expect(await opens(first)).toBe(true)
  expect(await opens(second)).toBe(false)
  const own = await request('/v1/commerce/access', { user: student })
  expect(await own.json()).toEqual({ moduleIds: [first] })

  expect(await audit(saved.id)).toMatchObject([
    {
      actorId: admin.id,
      action: 'access.granted',
      reason: 'Paid in cash',
      details: { userId: student.id, productId, moduleIds: [first], source: 'admin' },
    },
  ])
  expect(send).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
    userId: student.id,
    template: 'access_opened',
    params: { product: 'Product' },
  })
  const isEvent = and(
    eq(schema.analyticsEvents.userId, student.id),
    eq(schema.analyticsEvents.name, 'access_opened'),
  )
  expect(await db.$count(schema.analyticsEvents, isEvent)).toBe(1)
})

test('a new product content changes later grants only', async () => {
  await granted()
  await updateProduct(db, admin.id, productId, { moduleIds: [second] })
  expect(await opens(first)).toBe(true)
  expect(await opens(second)).toBe(false)

  // The same product now opens something new, so it can be given again.
  expect((await granted()).moduleIds).toEqual([second])
  expect((await grantsOf(student)).map((item) => item.moduleIds)).toEqual([[second], [first]])
})

test('revoking closes the module and keeps the record and the progress', async () => {
  const [lesson] = await db
    .insert(schema.lessons)
    .values({ moduleId: first, masteryPercent: 50 })
    .returning()
  if (!lesson) throw new Error('The lesson was not saved')
  const [version] = await db
    .insert(schema.lessonVersions)
    .values({ lessonId: lesson.id, versionNumber: 1, title: 'Lesson' })
    .returning()
  if (!version) throw new Error('The lesson version was not saved')
  await db
    .insert(schema.lessonProgress)
    .values({ userId: student.id, lessonId: lesson.id, lessonVersionId: version.id })
  const progress = () =>
    db.select().from(schema.lessonProgress).where(eq(schema.lessonProgress.userId, student.id))
  const before = await progress()
  expect(before).toHaveLength(1)
  const { id } = await granted()

  const response = await revoke(id)
  expect(response.status).toBe(200)
  const revoked = (await response.json()) as AccessGrant
  expect(revoked).toMatchObject({
    status: 'revoked',
    reason: 'Paid in cash',
    revokedBy: admin.id,
    revokeReason: 'Refunded',
    revokedAt: expect.any(String),
  })
  expect(await opens(first)).toBe(false)
  expect(await grantsOf(student)).toEqual([revoked])
  expect(await progress()).toEqual(before)

  await expectRefused(await revoke(id, 'Again'), 409, 'grant_already_revoked')
  expect(await audit(id)).toMatchObject([
    { action: 'access.granted' },
    { action: 'access.revoked', actorId: admin.id, reason: 'Refunded' },
  ])
  // Access can be given again after a revocation.
  await granted()
  expect(await opens(first)).toBe(true)
})

test('a module stays open while another active grant covers it', async () => {
  const single = await granted()
  await granted({ productId: await newProduct(first, second) })
  await revoke(single.id)
  expect(await opens(first)).toBe(true)
})

test('a repeated request does not create a second grant', async () => {
  const saved = await (await grant({}, 'repeat')).json()
  expect(await (await grant({}, 'repeat')).json()).toEqual(saved)
  await expectRefused(await grant(), 409, 'access_already_open')
  expect(await grantsOf(student)).toEqual([saved])
  expect(send).toHaveBeenCalledTimes(1)
})

test('a grant that cannot work is refused and leaves nothing behind', async () => {
  const deleted = await createTestUser(db, 'student')
  await db
    .update(schema.users)
    .set({ deletedAt: new Date() })
    .where(eq(schema.users.id, deleted.id))
  const entries = await db.$count(schema.auditEntries)

  await expectRefused(await grant({ reason: ' ' }), 400, 'invalid_request')
  await expectRefused(await grant({ userId: unknownId }), 404, 'user_not_found')
  await expectRefused(await grant({ userId: deleted.id }), 404, 'user_not_found')
  await expectRefused(await grant({ productId: unknownId }), 404, 'product_not_found')
  await expectRefused(await grant({ productId: await newProduct() }), 409, 'product_has_no_modules')
  await expectRefused(await revoke(unknownId), 404, 'grant_not_found')

  expect(await grantsOf(student)).toEqual([])
  expect(await db.$count(schema.auditEntries)).toBe(entries)
  expect(send).not.toHaveBeenCalled()
})

test('a confirmed purchase opens access once', async () => {
  const [price] = await db.insert(schema.prices).values({ productId, amount: 1000 }).returning()
  if (!price) throw new Error('The price was not saved')
  const [purchase] = await db
    .insert(schema.purchaseRequests)
    .values({
      userId: student.id,
      productId,
      priceId: price.id,
      listAmount: 1000,
      finalAmount: 1000,
      expiresAt: new Date(Date.now() + 60_000),
    })
    .returning()
  if (!purchase) throw new Error('The request was not saved')
  const input = {
    userId: student.id,
    productId,
    source: 'manual_payment',
    purchaseRequestId: purchase.id,
    grantedBy: admin.id,
    reason: null,
  } as const
  const confirm = () => db.transaction((tx) => grantAccess(tx, input))
  const saved = await confirm()
  await expect(confirm()).rejects.toThrow()
  expect(await grantsOf(student)).toEqual([saved])
  expect(await opens(first)).toBe(true)
  expect(await audit(saved.id)).toMatchObject([{ details: { purchaseRequestId: purchase.id } }])
})
