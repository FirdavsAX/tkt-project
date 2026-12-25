// @vitest-environment jsdom
import type { Role } from '@exam-prep/app-core'
import { createTestApp } from '@exam-prep/app-core/testing'
import type { StaffPurchase } from '@exam-prep/contracts/commerce-requests'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { Shell } from '../../app/Shell'
import { sections } from '../../app/sections'
import { routes } from './routes'

const localeFiles = import.meta.glob('../../locales/*/*.json', { eager: true, import: 'default' })

// jsdom has no modal dialogs.
HTMLDialogElement.prototype.showModal = function () {
  this.open = true
}
HTMLDialogElement.prototype.close = function () {
  this.open = false
}

const uuid = (number: number) => `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`
const now = '2026-01-02T10:00:00.000Z'
const request: StaffPurchase = {
  id: uuid(50),
  productId: uuid(1),
  productName: 'First product',
  listAmount: 150_000,
  finalAmount: 120_000,
  promoCode: 'NEW20',
  discountPercent: 20,
  status: 'open',
  decisionReason: null,
  expiresAt: now,
  closedAt: null,
  createdAt: now,
  userId: uuid(70),
  userName: 'Aziza',
  decidedBy: null,
}
const product = {
  id: uuid(1),
  name: 'First product',
  description: null,
  isActive: true,
  position: 4,
  moduleIds: [uuid(101)],
}
const price = {
  id: uuid(30),
  productId: uuid(1),
  amount: 150_000,
  createdBy: null,
  createdAt: now,
  endedAt: null,
}
const promo = {
  id: uuid(40),
  code: 'NEW20',
  discountPercent: 20,
  moduleId: uuid(101),
  startsAt: null,
  expiresAt: null,
  totalLimit: 10,
  perUserLimit: null,
  isEnabled: true,
  useCount: 3,
  createdAt: now,
}
const settings = {
  miniAppSalesEnabled: true,
  freeCodeOpensAccess: false,
  requestLifetimeDays: 3,
  paymentInstructions: null,
  paymentContact: null,
}

let answers: Record<string, (body: never) => unknown>
let requests: { route: string; query: URLSearchParams; body: unknown; key: string | null }[]

beforeEach(() => {
  requests = []
  answers = {
    'GET /v1/commerce/requests': () => ({ requests: [request], hasMore: true }),
    'GET /v1/commerce/products': () => ({
      products: [product, { ...product, id: uuid(2), name: 'Second product', position: 5 }],
    }),
    'GET /v1/commerce/prices': () => ({
      prices: [price, { ...price, id: uuid(31), amount: 100_000, endedAt: now }],
    }),
    'GET /v1/commerce/promo-codes': () => ({ promoCodes: [promo] }),
    'GET /v1/commerce/sales-settings': () => settings,
    'GET /v1/catalog/courses': () => ({
      courses: [
        {
          id: uuid(9),
          slug: 'c',
          title: 'Course',
          description: null,
          modules: [101, 102].map((id) => ({
            id: uuid(id),
            slug: 'm',
            title: `Module ${id}`,
            description: null,
            hasAccess: false,
          })),
        },
      ],
    }),
  }
  vi.stubGlobal('scrollTo', () => {})
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    const url = new URL(path, 'http://localhost')
    const route = `${init.method} ${url.pathname}`
    const body = init.body ? JSON.parse(String(init.body)) : undefined
    const key = new Headers(init.headers).get('idempotency-key')
    requests.push({ route, query: url.searchParams, body, key })
    const answer = answers[route]
    if (!answer) return refuse(404, 'not_found')
    const result = await answer(body as never)
    return result instanceof Response ? result : Response.json(result)
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const refuse = (status: number, code: string) =>
  Response.json({ error: { code, message: '' } }, { status })
const sent = (route: string) => requests.filter((item) => item.route === route)
const dialog = () => within(screen.getByRole('dialog'))
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const clickIn = (name: string) => fireEvent.click(dialog().getByRole('button', { name }))
const type = (name: string, value: string) =>
  fireEvent.change(screen.getByRole('textbox', { name }), { target: { value } })
const fill = (name: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(name), { target: { value } })

async function open(path = '/sales', roles: Role[] = ['admin']) {
  const app = await createTestApp({
    shell: <Shell />,
    sections,
    features: routes,
    localeFiles,
    roles,
    path,
  })
  render(app.element)
  return app
}

test.each(['/sales', '/sales/products', '/sales/promo-codes', '/sales/settings'])(
  'a methodist sees neither the menu entry nor %s',
  async (path) => {
    await open(path, ['methodist'])
    expect(await screen.findByText("You don't have access to this section")).toBeDefined()
    expect(screen.queryByRole('link', { name: 'Sales' })).toBeNull()
    expect(requests).toEqual([])
  },
)

test('starts with waiting requests, filters them and turns pages', async () => {
  await open()
  expect(await screen.findByRole('link', { name: 'Aziza' })).toBeDefined()
  expect(screen.getByText('120,000 soʻm')).toBeDefined()
  const last = () => sent('GET /v1/commerce/requests').at(-1)?.query
  expect(last()?.get('status')).toBe('open')
  click('Older')
  await waitFor(() => expect(last()?.get('offset')).toBe('50'))
  fill('Status', 'all')
  await waitFor(() => expect(last()?.get('offset')).toBe('0'))
  expect(last()?.get('status')).toBeNull()
  answers['GET /v1/commerce/requests'] = () => ({ requests: [], hasMore: false })
  fill('Status', 'open')
  fill('Status', 'expired')
  expect(await screen.findByText('There are no such requests')).toBeDefined()
})

test('confirms a payment only after a second look', async () => {
  answers[`POST /v1/commerce/requests/${uuid(50)}/confirm`] = () => ({
    ...request,
    status: 'confirmed',
  })
  await open()
  await screen.findByText('Aziza')
  click('Confirm')
  expect(dialog().getByText(/Check that the money has arrived/)).toBeDefined()
  expect(requests.some(({ route }) => route.startsWith('POST'))).toBe(false)
  clickIn('Confirm the payment')
  expect(await screen.findByText(/the module is open/)).toBeDefined()
  expect(screen.queryByRole('dialog')).toBeNull()
})

test('a rejection needs a reason, and a refused decision says why', async () => {
  const route = `POST /v1/commerce/requests/${uuid(50)}/reject`
  answers[route] = () => refuse(409, 'request_closed')
  await open()
  await screen.findByText('Aziza')
  click('Reject')
  clickIn('Reject the request')
  expect(dialog().getByText('Write the reason.')).toBeDefined()
  expect(sent(route)).toHaveLength(0)
  fill(/^Reason/, ' No money came ')
  clickIn('Reject the request')
  expect(await dialog().findByText('This request is already closed.')).toBeDefined()
  expect(sent(route)[0]?.body).toEqual({ reason: 'No money came' })
})

test('sets a price typed with spaces, refuses a wrong one and takes a product off sale', async () => {
  const route = `PUT /v1/commerce/products/${uuid(1)}/price`
  answers[route] = () => ({ price: null })
  await open('/sales/products')
  expect(await screen.findByText('On sale')).toBeDefined()
  expect(screen.getByText('No price')).toBeDefined()
  click('Price: First product')
  type('Price, soʻm', '12.5')
  clickIn('Save')
  expect(dialog().getByText(/Write a whole number/)).toBeDefined()
  type('Price, soʻm', '200 000')
  clickIn('Save')
  await waitFor(() => expect(sent(route)[0]?.body).toEqual({ amount: 200_000 }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  click('Price: First product')
  type('Price, soʻm', '')
  expect(dialog().getByText(/will go off sale/)).toBeDefined()
  clickIn('Save')
  await waitFor(() => expect(sent(route)[1]?.body).toEqual({ amount: null }))
})

test('creates a product at the end of the list and edits one', async () => {
  answers['POST /v1/commerce/products'] = () => product
  answers[`PATCH /v1/commerce/products/${uuid(1)}`] = () => product
  await open('/sales/products')
  await screen.findByText('First product')
  click('New product')
  clickIn('Save')
  expect(dialog().getByText('Write a name.')).toBeDefined()
  expect(dialog().getByText('Choose at least one module.')).toBeDefined()
  fill(/^Name/, 'Package')
  fireEvent.click(await dialog().findByRole('checkbox', { name: 'Module 102' }))
  clickIn('Save')
  await waitFor(() => expect(sent('POST /v1/commerce/products')).toHaveLength(1))
  const [created] = sent('POST /v1/commerce/products')
  expect(created?.body).toEqual({
    name: 'Package',
    description: null,
    moduleIds: [uuid(102)],
    isActive: true,
    position: 6,
  })
  expect(created?.key).toBeTruthy()
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  click('Edit: First product')
  fireEvent.click(dialog().getByRole('checkbox', { name: 'Switched on for sale' }))
  clickIn('Save')
  await waitFor(() =>
    expect(sent(`PATCH /v1/commerce/products/${uuid(1)}`)[0]?.body).toMatchObject({
      isActive: false,
    }),
  )
})

test('creates, edits and switches off a promo code', async () => {
  answers['POST /v1/commerce/promo-codes'] = () => refuse(409, 'promo_code_taken')
  const change = `PATCH /v1/commerce/promo-codes/${uuid(40)}`
  answers[change] = () => promo
  await open('/sales/promo-codes')
  expect(await screen.findByText('3 / 10')).toBeDefined()
  click('New promo code')
  clickIn('Save')
  expect(dialog().getByText('Write a whole number from 1 to 100.')).toBeDefined()
  fill(/^Code/, 'free')
  fill(/^Discount, %/, '100')
  expect(await dialog().findByText(/an administrator still confirms/)).toBeDefined()
  clickIn('Save')
  expect(await dialog().findByText('This code already exists.')).toBeDefined()
  expect(sent('POST /v1/commerce/promo-codes')[0]?.body).toMatchObject({
    code: 'FREE',
    discountPercent: 100,
    moduleId: null,
  })
  clickIn('Cancel')

  click('Edit: NEW20')
  fill('Limit per student', '1')
  clickIn('Save')
  await waitFor(() => expect(sent(change)[0]?.body).toEqual({ perUserLimit: 1 }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  click('Switch off: NEW20')
  await waitFor(() => expect(sent(change)[1]?.body).toEqual({ isEnabled: false }))
})

test('shows every use of a code', async () => {
  answers[`GET /v1/commerce/promo-codes/${uuid(40)}/redemptions`] = () => ({
    redemptions: [
      {
        id: uuid(60),
        userId: uuid(70),
        purchaseRequestId: uuid(50),
        discountPercent: 20,
        status: 'returned',
        settledAt: now,
        createdAt: now,
      },
    ],
    hasMore: false,
  })
  await open('/sales/promo-codes')
  await screen.findByText('NEW20')
  click('History: NEW20')
  expect(await dialog().findByText('Returned')).toBeDefined()
})

test('switches Mini App sales off together with the payment texts', async () => {
  const route = 'PUT /v1/commerce/sales-settings'
  answers[route] = (body) => body
  await open('/sales/settings')
  expect(await screen.findByText(/cannot know how to pay/)).toBeDefined()
  fireEvent.click(screen.getByRole('checkbox', { name: 'Sales are on in the Mini App' }))
  fill('Payment instructions', 'Card 8600')
  fill('Days a request waits', '0')
  click('Save')
  expect(screen.getByText('Write a whole number from 1 to 90.')).toBeDefined()
  fill('Days a request waits', '5')
  click('Save')
  expect(await screen.findByText('The settings are saved')).toBeDefined()
  expect(sent(route).map(({ body }) => body)).toEqual([
    {
      ...settings,
      miniAppSalesEnabled: false,
      requestLifetimeDays: 5,
      paymentInstructions: 'Card 8600',
    },
  ])
})

test.each([
  ['/sales', 'GET /v1/commerce/requests'],
  ['/sales/products', 'GET /v1/commerce/prices'],
  ['/sales/promo-codes', 'GET /v1/commerce/promo-codes'],
  ['/sales/settings', 'GET /v1/commerce/sales-settings'],
])('offers to try again when %s does not load', async (path, route) => {
  const answer = answers[route]
  answers[route] = () => refuse(500, 'internal_error')
  await open(path)
  await screen.findByRole('alert')
  if (answer) answers[route] = answer
  click('Try again')
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
})
