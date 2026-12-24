import type { Product } from '@exam-prep/contracts/commerce-products'
import { eq } from 'drizzle-orm'
import { beforeAll, expect, test } from 'vitest'
import type { CurrentUser } from '../../../core/services'
import { createTestApp, createTestUser } from '../../../core/testing'
import { schema } from '../../../db'
import { seed } from '../../../db/seed/seed'
import { createTestDatabase, type TestDatabase } from '../../../db/testing'

const path = '/v1/commerce/products'
const unknownId = '00000000-0000-4000-8000-000000000001'
let db: TestDatabase
let request: ReturnType<typeof createTestApp>['request']
let admin: CurrentUser
let first: string
let second: string

beforeAll(async () => {
  db = await createTestDatabase()
  await seed(db)
  request = createTestApp({ db }).request
  admin = await createTestUser(db, 'admin')
  const modules = await db.select().from(schema.modules).orderBy(schema.modules.position)
  ;[first, second] = modules.map((module) => module.id) as [string, string]
})

const create = (json: unknown, key: string = crypto.randomUUID()) =>
  request(path, { user: admin, json, headers: { 'idempotency-key': key } })

const change = (id: string, json: unknown) =>
  request(`${path}/${id}`, { method: 'PATCH', user: admin, json })

const audit = (id: string) =>
  db.select().from(schema.auditEntries).where(eq(schema.auditEntries.entityId, id))

test('only an admin sees or changes products', async () => {
  const student = await createTestUser(db, 'student')
  const methodist = await createTestUser(db, 'methodist')
  const headers = { 'idempotency-key': 'refused' }
  const json = { name: 'Refused', moduleIds: [first] }
  for (const [user, status] of [
    [undefined, 401],
    [student, 403],
    [methodist, 403],
  ] as const) {
    const as = user ? { user } : {}
    expect((await request(path, as)).status).toBe(status)
    expect((await request(path, { ...as, json, headers })).status).toBe(status)
    const changed = await request(`${path}/${unknownId}`, { ...as, method: 'PATCH', json })
    expect(changed.status).toBe(status)
  }
  expect(await db.$count(schema.products)).toBe(0)
})

test('an admin creates a product once and changes its content', async () => {
  const input = { name: ' Both ', moduleIds: [second, first] }
  const response = await create(input, 'create')
  expect(response.status).toBe(201)
  const product = (await response.json()) as Product
  expect(product).toMatchObject({ name: 'Both', isActive: false, moduleIds: [first, second] })
  expect(await (await create(input, 'create')).json()).toEqual(product)

  const changed = await change(product.id, { isActive: true, moduleIds: [second] })
  expect(changed.status).toBe(200)
  const expected = { ...product, isActive: true, moduleIds: [second] }
  expect(await changed.json()).toEqual(expected)
  expect(await (await request(path, { user: admin })).json()).toEqual({ products: [expected] })
  expect(await audit(product.id)).toMatchObject([
    { action: 'product.created', actorId: admin.id },
    { action: 'product.updated', details: { isActive: true, moduleIds: [second] } },
  ])
})

test('a refused change leaves the product as it was', async () => {
  const product = (await (await create({ name: 'Kept', moduleIds: [first] })).json()) as Product
  for (const json of [{}, { moduleIds: [] }, { moduleIds: [first, first] }, { name: ' ' }]) {
    expect((await change(product.id, json)).status).toBe(400)
  }
  const refused = await change(product.id, { name: 'Lost', moduleIds: [second, unknownId] })
  expect(refused.status).toBe(404)
  expect(await refused.json()).toMatchObject({ error: { code: 'module_not_found' } })
  const missing = await change(unknownId, { name: 'Missing' })
  expect(await missing.json()).toMatchObject({ error: { code: 'product_not_found' } })

  const { products } = (await (await request(path, { user: admin })).json()) as {
    products: Product[]
  }
  expect(products.find(({ id }) => id === product.id)).toEqual(product)
  expect(await audit(product.id)).toHaveLength(1)
})
