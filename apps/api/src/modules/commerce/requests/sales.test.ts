import type { AccessGrant } from '@exam-prep/contracts/commerce-access'
import type { OfferList, Price, SalesSettings } from '@exam-prep/contracts/commerce-prices'
import type { PromoCode, PromoRedemptionList } from '@exam-prep/contracts/commerce-promo'
import type {
  OwnPurchases,
  PurchaseRequest,
  StaffPurchaseList,
} from '@exam-prep/contracts/commerce-requests'
import { eq } from 'drizzle-orm'
import { beforeAll, beforeEach, expect, test, vi } from 'vitest'
import type { CurrentUser } from '../../../core/services'
import { createTestApp, createTestUser } from '../../../core/testing'
import { schema } from '../../../db'
import { seed } from '../../../db/seed/seed'
import { createTestDatabase, type TestDatabase } from '../../../db/testing'
import { closeExpiredRequests } from '.'

const base = '/v1/commerce'
const unknownId = '00000000-0000-4000-8000-000000000001'
const send = vi.fn(async () => {})
const settings: SalesSettings = {
  miniAppSalesEnabled: true,
  freeCodeOpensAccess: false,
  requestLifetimeDays: 3,
  paymentInstructions: 'Pay by card',
  paymentContact: '@cashier',
}
let db: TestDatabase
let request: ReturnType<typeof createTestApp>['request']
let admin: CurrentUser
let student: CurrentUser
let other: CurrentUser
let first: string
let second: string
let productId: string

beforeAll(async () => {
  db = await createTestDatabase()
  await seed(db)
  const modules = await db.select().from(schema.modules).orderBy(schema.modules.position)
  ;[first, second] = modules.map((module) => module.id) as [string, string]
  admin = await createTestUser(db, 'admin')
  request = createTestApp({ db, services: { messages: { send } } }).request
})
beforeEach(async () => {
  student = await createTestUser(db, 'student')
  other = await createTestUser(db, 'student')
  productId = await newProduct([first])
  expect((await setPrice(100_000)).status).toBe(200)
  await saveSettings({})
  send.mockClear()
})

async function newProduct(moduleIds: string[], isActive = true) {
  const [product] = await db
    .insert(schema.products)
    .values({ name: 'Product', isActive })
    .returning()
  if (!product) throw new Error('The product was not saved')
  await db
    .insert(schema.productModules)
    .values(moduleIds.map((moduleId) => ({ productId: product.id, moduleId })))
  return product.id
}

const setPrice = (amount: number | null, id = productId) =>
  request(`${base}/products/${id}/price`, { method: 'PUT', user: admin, json: { amount } })

const saveSettings = async (change: Partial<SalesSettings>) => {
  const json = { ...settings, ...change }
  const saved = await request(`${base}/sales-settings`, { method: 'PUT', user: admin, json })
  expect(saved.status).toBe(200)
}

async function read<T>(response: Response | Promise<Response>, status = 200) {
  const answer = await response
  expect(answer.status).toBe(status)
  return (await answer.json()) as T
}

async function expectRefused(response: Response | Promise<Response>, status: number, code: string) {
  expect(await read(response, status)).toMatchObject({ error: { code } })
}

const offers = (channel = 'web') =>
  read<OfferList>(request(`${base}/offers?channel=${channel}`, { user: student }))

let codes = 0
const newPromo = (input: object = {}) =>
  read<PromoCode>(
    request(`${base}/promo-codes`, {
      user: admin,
      json: { code: `code-${++codes}`, discountPercent: 20, ...input },
      headers: { 'idempotency-key': crypto.randomUUID() },
    }),
    201,
  )

interface Buy {
  user?: CurrentUser
  promoCode?: string
  productId?: string
  channel?: string
  key?: string
}
const buy = ({ user = student, channel = 'web', key, ...input }: Buy = {}) =>
  request(`${base}/requests?channel=${channel}`, {
    user,
    json: { productId, ...input },
    headers: { 'idempotency-key': key ?? crypto.randomUUID() },
  })
const bought = (input?: Buy) => read<PurchaseRequest>(buy(input), 201)

const decide = (id: string, action: string, user = admin, json?: object) =>
  request(`${base}/requests/${id}/${action}`, { method: 'POST', user, ...(json && { json }) })

const mine = (channel = 'web', user = student) =>
  read<OwnPurchases>(request(`${base}/requests/mine?channel=${channel}`, { user }))

const grants = async () =>
  (
    await read<{ grants: AccessGrant[] }>(
      request(`${base}/grants?userId=${student.id}`, { user: admin }),
    )
  ).grants

const redemptions = async (promo: PromoCode) =>
  (
    await read<PromoRedemptionList>(
      request(`${base}/promo-codes/${promo.id}/redemptions`, { user: admin }),
    )
  ).redemptions

const makeOverdue = (id: string) =>
  db
    .update(schema.purchaseRequests)
    .set({ expiresAt: new Date(Date.now() - 1000) })
    .where(eq(schema.purchaseRequests.id, id))

const audit = (id: string) =>
  db.select().from(schema.auditEntries).where(eq(schema.auditEntries.entityId, id))

test('only an admin manages prices, settings, promo codes and requests', async () => {
  const { id } = await bought()
  const promo = await newPromo()
  const headers = { 'idempotency-key': 'refused' }
  const adminOnly = [
    ['GET', '/prices'],
    ['PUT', `/products/${productId}/price`, { amount: 1 }],
    ['GET', '/sales-settings'],
    ['PUT', '/sales-settings', settings],
    ['GET', '/promo-codes'],
    ['POST', '/promo-codes', { code: 'MINE', discountPercent: 100 }],
    ['PATCH', `/promo-codes/${promo.id}`, { discountPercent: 100 }],
    ['GET', `/promo-codes/${promo.id}/redemptions`],
    ['GET', '/requests'],
    ['POST', `/requests/${id}/confirm`],
    ['POST', `/requests/${id}/reject`, { reason: 'No' }],
  ] as const
  const methodist = await createTestUser(db, 'methodist')
  for (const [method, path, json] of adminOnly) {
    const input = { method, headers, ...(json && { json }) }
    expect((await request(base + path, input)).status).toBe(401)
    expect((await request(base + path, { ...input, user: student })).status).toBe(403)
    expect((await request(base + path, { ...input, user: methodist })).status).toBe(403)
  }
  const signedIn = [
    ['GET', '/offers?channel=web'],
    ['GET', '/requests/mine?channel=web'],
    ['POST', '/quotes?channel=web'],
    ['POST', '/requests?channel=web'],
    ['POST', `/requests/${id}/cancel`],
  ] as const
  for (const [method, path] of signedIn) {
    const json = method === 'POST' ? { json: { productId } } : {}
    expect((await request(base + path, { method, headers, ...json })).status).toBe(401)
  }
  expect((await mine()).requests).toMatchObject([{ id, status: 'open' }])
})

test('only an active product with a price is for sale', async () => {
  const unpriced = await newProduct([second])
  const inactive = await newProduct([second], false)
  expect((await setPrice(5000, inactive)).status).toBe(200)

  const { salesOpen, offers: list } = await offers()
  expect(salesOpen).toBe(true)
  const ids = list.map((offer) => offer.productId)
  expect(ids).toContain(productId)
  expect(ids).not.toContain(unpriced)
  expect(ids).not.toContain(inactive)
  for (const id of [unpriced, inactive, unknownId]) {
    await expectRefused(buy({ productId: id }), 409, 'not_for_sale')
  }

  expect((await setPrice(null)).status).toBe(200)
  await expectRefused(buy(), 409, 'not_for_sale')
  await expectRefused(setPrice(1, unknownId), 404, 'product_not_found')
  await expectRefused(setPrice(0), 400, 'invalid_request')
})

test('a new price keeps the history and the amounts of earlier requests', async () => {
  const saved = await bought()
  await setPrice(150_000)
  await setPrice(150_000)
  const { prices } = await read<{ prices: Price[] }>(request(`${base}/prices`, { user: admin }))
  const history = prices.filter((price) => price.productId === productId)
  expect(history.map((price) => [price.amount, price.endedAt === null])).toEqual([
    [150_000, true],
    [100_000, false],
  ])
  expect((await audit(productId)).map((entry) => entry.details)).toEqual([
    { from: null, to: 100_000 },
    { from: 100_000, to: 150_000 },
  ])
  expect((await mine()).requests).toEqual([saved])
  expect((await bought({ user: other })).listAmount).toBe(150_000)
})

test('a confirmed request opens access once', async () => {
  const promo = await newPromo()
  const saved = await bought({ promoCode: promo.code.toLowerCase() })
  expect(saved).toMatchObject({
    status: 'open',
    listAmount: 100_000,
    finalAmount: 80_000,
    promoCode: promo.code,
    discountPercent: 20,
  })
  const lifetime = Date.parse(saved.expiresAt) - Date.parse(saved.createdAt)
  expect(lifetime).toBe(3 * 24 * 60 * 60 * 1000)
  // A partial discount opens nothing by itself.
  expect(await grants()).toEqual([])
  expect(await mine()).toMatchObject({
    paymentInstructions: 'Pay by card',
    paymentContact: '@cashier',
    requests: [saved],
  })

  const answers = await Promise.all([decide(saved.id, 'confirm'), decide(saved.id, 'confirm')])
  expect(answers.map((answer) => answer.status).sort()).toEqual([200, 409])
  await expectRefused(decide(saved.id, 'confirm'), 409, 'request_closed')
  await expectRefused(decide(saved.id, 'reject', admin, { reason: 'Late' }), 409, 'request_closed')
  await expectRefused(decide(saved.id, 'cancel', student), 409, 'request_closed')
  expect(await grants()).toMatchObject([
    { source: 'manual_payment', grantedBy: admin.id, moduleIds: [first], status: 'active' },
  ])
  expect(await redemptions(promo)).toMatchObject([{ status: 'used', userId: student.id }])
  expect(await audit(saved.id)).toMatchObject([
    { action: 'purchase_request.confirmed', actorId: admin.id },
  ])
  expect(send).toHaveBeenCalledTimes(1)
  await expectRefused(buy(), 409, 'access_already_open')
})

test('a rejected or cancelled request gives the promo code back', async () => {
  const promo = await newPromo({ totalLimit: 1 })
  const rejected = await bought({ promoCode: promo.code })
  await expectRefused(decide(rejected.id, 'reject', admin, { reason: ' ' }), 400, 'invalid_request')
  expect((await decide(rejected.id, 'reject', admin, { reason: 'No receipt' })).status).toBe(200)

  const cancelled = await bought({ promoCode: promo.code })
  await expectRefused(decide(cancelled.id, 'cancel', other), 404, 'request_not_found')
  expect((await decide(cancelled.id, 'cancel', student)).status).toBe(204)

  await bought({ user: other, promoCode: promo.code })
  expect((await redemptions(promo)).map((row) => row.status)).toEqual([
    'reserved',
    'returned',
    'returned',
  ])
  expect((await mine()).requests).toMatchObject([
    { status: 'cancelled' },
    { status: 'rejected', decisionReason: 'No receipt' },
  ])
  expect(await audit(rejected.id)).toMatchObject([
    { action: 'purchase_request.rejected', reason: 'No receipt' },
  ])
  expect(await grants()).toEqual([])
  await expectRefused(decide(unknownId, 'confirm'), 404, 'request_not_found')
})

test('an unpaid request closes in time and gives the promo code back', async () => {
  const promo = await newPromo({ totalLimit: 1 })
  const overdue = await bought({ promoCode: promo.code })
  const waiting = await bought({ user: other })
  await makeOverdue(overdue.id)
  await closeExpiredRequests(db)
  expect((await mine()).requests).toMatchObject([{ id: overdue.id, status: 'expired' }])
  expect((await mine('web', other)).requests).toMatchObject([{ id: waiting.id, status: 'open' }])
  expect(await redemptions(promo)).toMatchObject([{ status: 'returned' }])

  // Without waiting for the job: an overdue request neither blocks a new one nor can be confirmed.
  const second = await bought({ promoCode: promo.code })
  await makeOverdue(second.id)
  await expectRefused(decide(second.id, 'confirm'), 409, 'request_closed')
  const third = await bought({ promoCode: promo.code })
  await makeOverdue(third.id)
  await bought({ promoCode: promo.code })
})

test('a product has one open request per student, and a repeat creates nothing', async () => {
  const saved = await bought({ key: 'repeat' })
  expect(await bought({ key: 'repeat' })).toEqual(saved)
  await expectRefused(buy(), 409, 'request_already_open')
  expect((await mine()).requests).toHaveLength(1)
})

test('two students cannot take the last use of a code', async () => {
  const promo = await newPromo({ totalLimit: 1 })
  const answers = await Promise.all([
    buy({ promoCode: promo.code }),
    buy({ user: other, promoCode: promo.code }),
  ])
  expect(answers.map((answer) => answer.status).sort()).toEqual([201, 409])
  const refused = answers.find((answer) => answer.status === 409)
  expect(await refused?.json()).toMatchObject({ error: { code: 'promo_used_up' } })
  expect(await redemptions(promo)).toHaveLength(1)
})

test('a personal limit covers every product', async () => {
  const promo = await newPromo({ perUserLimit: 1 })
  await bought({ promoCode: promo.code })
  const another = await newProduct([second])
  await setPrice(5000, another)
  await expectRefused(buy({ productId: another, promoCode: promo.code }), 409, 'promo_user_limit')
  await bought({ user: other, promoCode: promo.code })
})

test('a full discount opens access only when the setting allows it', async () => {
  const promo = await newPromo({ discountPercent: 100 })
  const waiting = await bought({ user: other, promoCode: promo.code })
  expect(waiting).toMatchObject({ status: 'open', finalAmount: 0 })

  await saveSettings({ freeCodeOpensAccess: true })
  const partial = await newPromo({ discountPercent: 99 })
  const paid = await bought({ promoCode: partial.code })
  expect(paid.status).toBe('open')
  expect(await grants()).toEqual([])
  await decide(paid.id, 'cancel', student)

  const quote = await request(`${base}/quotes?channel=web`, {
    user: student,
    json: { productId, promoCode: promo.code },
  })
  expect(await quote.json()).toEqual({
    listAmount: 100_000,
    discountPercent: 100,
    finalAmount: 0,
    opensAccess: true,
  })
  expect(await grants()).toEqual([])

  expect(await bought({ promoCode: promo.code })).toMatchObject({ status: 'confirmed' })
  const [grant] = await grants()
  expect(grant).toMatchObject({ source: 'promo_code', grantedBy: null, moduleIds: [first] })
  expect(await audit(grant?.id ?? '')).toMatchObject([{ action: 'access.granted', actorId: null }])
  expect((await redemptions(promo)).map((row) => row.status)).toEqual(['used', 'reserved'])
  expect(send).toHaveBeenCalledTimes(1)
})

test('one server setting closes sales in the Mini App and not on the web', async () => {
  const saved = await bought({ channel: 'mini_app' })
  expect((await offers('mini_app')).salesOpen).toBe(true)

  await saveSettings({ miniAppSalesEnabled: false })
  expect(await offers('mini_app')).toEqual({ salesOpen: false, offers: [] })
  expect(await mine('mini_app')).toEqual({
    salesOpen: false,
    paymentInstructions: null,
    paymentContact: null,
    requests: [],
  })
  await expectRefused(buy({ user: other, channel: 'mini_app' }), 403, 'sales_closed')
  const quote = (channel: string) =>
    request(`${base}/quotes?channel=${channel}`, { user: other, json: { productId } })
  await expectRefused(quote('mini_app'), 403, 'sales_closed')

  expect((await offers('web')).offers.length).toBeGreaterThan(0)
  expect((await mine('web')).requests).toEqual([saved])
  expect((await quote('web')).status).toBe(200)
  await bought({ user: other })
  // A client that does not say where it runs gets nothing.
  expect((await request(`${base}/offers`, { user: student })).status).toBe(400)
})

test('a broken setting closes the Mini App', async () => {
  const isSales = eq(schema.appSettings.key, 'commerce.sales')
  await db.update(schema.appSettings).set({ value: {} }).where(isSales)
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  expect((await offers('mini_app')).salesOpen).toBe(false)
  expect((await offers('web')).salesOpen).toBe(true)
  expect(log).toHaveBeenCalled()
  log.mockRestore()
})

test('an admin edits and switches off a code without touching saved amounts', async () => {
  const promo = await newPromo({ moduleId: first })
  const saved = await bought({ promoCode: promo.code })
  const patch = (json: object, id = promo.id) =>
    request(`${base}/promo-codes/${id}`, { method: 'PATCH', user: admin, json })
  const changed = await read<PromoCode>(patch({ discountPercent: 50, totalLimit: 5 }))
  expect(changed).toMatchObject({ discountPercent: 50, moduleId: first, useCount: 1 })
  expect((await mine()).requests).toEqual([saved])
  expect(await bought({ user: other, promoCode: promo.code })).toMatchObject({
    finalAmount: 50_000,
  })

  expect(await read(patch({ isEnabled: false }))).toMatchObject({ isEnabled: false, totalLimit: 5 })
  const third = await createTestUser(db, 'student')
  await expectRefused(buy({ user: third, promoCode: promo.code }), 409, 'promo_not_valid')
  await expectRefused(buy({ user: third, promoCode: 'NO-SUCH' }), 409, 'promo_not_valid')
  expect(await audit(promo.id)).toMatchObject([
    { action: 'promo_code.created' },
    { action: 'promo_code.updated' },
    { action: 'promo_code.updated', details: { isEnabled: false } },
  ])

  const dates = { startsAt: '2030-01-02T00:00:00Z', expiresAt: '2030-01-01T00:00:00Z' }
  await expectRefused(patch(dates), 400, 'promo_dates_invalid')
  await expectRefused(patch({ moduleId: unknownId }), 404, 'promo_module_not_found')
  await expectRefused(patch({ isEnabled: true }, unknownId), 404, 'promo_code_not_found')
  const again = request(`${base}/promo-codes`, {
    user: admin,
    json: { code: promo.code, discountPercent: 1 },
    headers: { 'idempotency-key': crypto.randomUUID() },
  })
  await expectRefused(again, 409, 'promo_code_taken')
})

test('a request is not confirmed when an admin has already opened the modules', async () => {
  const saved = await bought()
  const given = await request(`${base}/grants`, {
    user: admin,
    json: { userId: student.id, productId, reason: 'Gift' },
    headers: { 'idempotency-key': crypto.randomUUID() },
  })
  expect(given.status).toBe(201)
  await expectRefused(decide(saved.id, 'confirm'), 409, 'access_already_open')
  expect(await grants()).toHaveLength(1)
  expect((await mine()).requests).toMatchObject([{ status: 'open' }])
})

test('an admin finds requests by status and student', async () => {
  const saved = await bought()
  const cancelled = await bought({ user: other })
  await decide(cancelled.id, 'cancel', other)
  const find = (query: string) =>
    read<StaffPurchaseList>(request(`${base}/requests?${query}`, { user: admin }))
  expect((await find(`userId=${student.id}`)).requests).toMatchObject([
    { id: saved.id, userId: student.id, decidedBy: null },
  ])
  expect((await find(`userId=${other.id}&status=open`)).requests).toEqual([])
  expect(await find('limit=1')).toMatchObject({ requests: [{ id: cancelled.id }], hasMore: true })
})
