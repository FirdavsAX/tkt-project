// @vitest-environment jsdom
import { createTestApp } from '@exam-prep/app-core/testing'
import type { PurchaseRequest } from '@exam-prep/contracts/commerce-requests'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Outlet } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { TelegramWebApp } from '../../app/telegram'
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
const offer = (id: number, name: string, amount: number) => ({
  productId: uuid(id),
  name,
  description: null,
  moduleIds: [uuid(id + 100)],
  amount,
})
const purchase = (values: Partial<PurchaseRequest> = {}): PurchaseRequest => ({
  id: uuid(50),
  productId: uuid(1),
  productName: 'First module',
  listAmount: 150_000,
  finalAmount: 120_000,
  promoCode: 'NEW20',
  discountPercent: 20,
  status: 'open',
  decisionReason: null,
  expiresAt: now,
  closedAt: null,
  createdAt: now,
  ...values,
})
const quote = {
  listAmount: 150_000,
  discountPercent: 20,
  finalAmount: 120_000,
  opensAccess: false,
}

let owned: string[]
let own: PurchaseRequest[]
let pay: { paymentInstructions: string | null; paymentContact: string | null }
let salesOpen: (channel: string | null) => boolean
let answers: Record<string, (body: never) => unknown>
let requests: { route: string; channel: string | null; body: unknown; key: string | null }[]

beforeEach(() => {
  owned = [uuid(102)]
  own = []
  pay = { paymentInstructions: 'Card 8600', paymentContact: '@cashier' }
  salesOpen = () => true
  requests = []
  answers = {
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
            hasAccess: owned.includes(uuid(id)),
          })),
        },
      ],
    }),
    'POST /v1/commerce/quotes': () => quote,
    'POST /v1/commerce/requests': () => {
      own = [purchase()]
      return own[0]
    },
  }
  vi.stubGlobal('scrollTo', () => {})
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    const url = new URL(path, 'http://localhost')
    const route = `${init.method} ${url.pathname}`
    const channel = url.searchParams.get('channel')
    const body = init.body ? JSON.parse(String(init.body)) : undefined
    requests.push({ route, channel, body, key: new Headers(init.headers).get('idempotency-key') })
    const open = salesOpen(channel)
    const nothing = { paymentInstructions: null, paymentContact: null, requests: [] }
    // Answers as the server does: nothing about prices where sales are switched off.
    if (route === 'GET /v1/commerce/offers') {
      const offers = [offer(1, 'First module', 150_000), offer(2, 'Second module', 90_000)]
      return Response.json({ salesOpen: open, offers: open ? offers : [] })
    }
    if (route === 'GET /v1/commerce/requests/mine') {
      return Response.json({ salesOpen: open, ...(open ? { ...pay, requests: own } : nothing) })
    }
    const answer = answers[route]
    if (!answer) return refuse(404, 'not_found')
    const result = await answer(body as never)
    return result instanceof Response ? result : Response.json(result)
  })
})
afterEach(() => {
  cleanup()
  delete window.Telegram
  vi.unstubAllGlobals()
})

const refuse = (status: number, code: string) =>
  Response.json({ error: { code, message: '' } }, { status })
const sent = (route: string) => requests.filter((request) => request.route === route)
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const typeCode = async (value: string) =>
  fireEvent.change(await screen.findByLabelText('Promo code (optional)'), { target: { value } })

async function open(path = '/purchase') {
  const app = await createTestApp({
    shell: <Outlet />,
    sections: [],
    features: routes,
    localeFiles,
    path,
  })
  render(app.element)
  return app
}

test('shows prices, what is open already, and what a payment opens', async () => {
  await open()
  expect(await screen.findByText('150,000 soʻm')).toBeDefined()
  expect(screen.getByText(/Payment opens the module's tests/)).toBeDefined()
  const second = screen.getByRole('heading', { name: 'Second module' }).closest('li')
  expect(second?.textContent).toContain('Open for you')
  expect(second?.textContent).not.toContain('90,000')
  expect(screen.getAllByRole('link')).toHaveLength(1)
  expect(new Set(requests.map(({ channel }) => channel))).toEqual(new Set(['web', null]))
})

test('applies a code, sends the request and shows how to pay', async () => {
  await open(`/purchase/${uuid(1)}`)
  await typeCode(' new20 ')
  // A typed code that was not applied must not end in the full price.
  click('Send a request')
  expect(screen.getByText(/not applied yet/)).toBeDefined()
  click('Apply')
  expect(await screen.findByText('Discount: NEW20, 20%')).toBeDefined()
  expect(screen.getByText('120,000 soʻm')).toBeDefined()
  click('Send a request')

  expect(await screen.findByText('Card 8600')).toBeDefined()
  expect(screen.getByRole('link', { name: '@cashier' }).getAttribute('href')).toBe(
    'https://t.me/cashier',
  )
  expect(screen.getByText('NEW20 (−20%)')).toBeDefined()
  expect(sent('POST /v1/commerce/requests')).toMatchObject([
    { channel: 'web', body: { productId: uuid(1), promoCode: 'NEW20' } },
  ])
})

test('says why a code does not work and forgets a discount when the code changes', async () => {
  await open(`/purchase/${uuid(1)}`)
  await typeCode('NEW20')
  click('Apply')
  await screen.findByText('Discount: NEW20, 20%')
  answers['POST /v1/commerce/quotes'] = () => refuse(409, 'promo_expired')
  await typeCode('OLD')
  expect(screen.queryByText(/Discount/)).toBeNull()
  expect(screen.getByText('150,000 soʻm')).toBeDefined()
  click('Apply')
  expect(await screen.findByText('The promo code has expired.')).toBeDefined()
  await typeCode('')
  click('Apply')
  expect(screen.getByText('Type a promo code first.')).toBeDefined()
})

test('a retry after a lost connection keeps its key', async () => {
  const create = answers['POST /v1/commerce/requests']
  answers['POST /v1/commerce/requests'] = () => Promise.reject(new TypeError('Failed to fetch'))
  await open(`/purchase/${uuid(1)}`)
  await screen.findByText('150,000 soʻm')
  click('Send a request')
  expect((await screen.findByRole('alert')).textContent).toContain('could not be reached')
  if (create) answers['POST /v1/commerce/requests'] = create
  click('Send a request')
  await screen.findByText('Card 8600')
  const keys = sent('POST /v1/commerce/requests').map(({ key }) => key)
  expect(keys).toHaveLength(2)
  expect(keys[0]).toBeTruthy()
  expect(keys[1]).toBe(keys[0])
})

test('a full discount opens the module at once', async () => {
  answers['POST /v1/commerce/quotes'] = () => ({
    ...quote,
    discountPercent: 100,
    finalAmount: 0,
    opensAccess: true,
  })
  answers['POST /v1/commerce/requests'] = () => {
    owned.push(uuid(101))
    own = [purchase({ status: 'confirmed', finalAmount: 0 })]
    return own[0]
  }
  await open(`/purchase/${uuid(1)}`)
  await typeCode('FREE')
  click('Apply')
  await screen.findByRole('button', { name: 'Open for free' })
  click('Open for free')
  expect(await screen.findByText('The module is open')).toBeDefined()
})

test('shows every state of a request and cancels an open one', async () => {
  own = [
    purchase(),
    purchase({ id: uuid(51), status: 'rejected', decisionReason: 'No money came', closedAt: now }),
    purchase({ id: uuid(52), status: 'expired', closedAt: now }),
  ]
  answers[`POST /v1/commerce/requests/${uuid(50)}/cancel`] = () => {
    own = own.map((item) => (item.status === 'open' ? { ...item, status: 'cancelled' } : item))
    return new Response(null, { status: 204 })
  }
  await open()
  expect(await screen.findByText('Reason: No money came')).toBeDefined()
  expect(screen.getByText('Expired')).toBeDefined()
  click('Cancel the request')
  fireEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel the request' }),
  )
  expect(await screen.findByText('Cancelled')).toBeDefined()
  expect(screen.getByText('The request is cancelled')).toBeDefined()
  expect(screen.queryByText('Card 8600')).toBeNull()
})

test('does not ask for money without instructions or when nothing is owed', async () => {
  pay = { paymentInstructions: null, paymentContact: null }
  own = [purchase()]
  await open()
  expect(await screen.findByText(/Do not pay now/)).toBeDefined()
  cleanup()
  own = [purchase({ finalAmount: 0 })]
  await open()
  expect(await screen.findByText(/nothing to pay/)).toBeDefined()
})

test('the Mini App shows no price and no way to pay when its sales are off, the web does', async () => {
  own = [purchase()]
  salesOpen = (channel) => channel === 'web'
  window.Telegram = { WebApp: { initData: 'signed' } as TelegramWebApp }
  for (const path of ['/purchase', `/purchase/${uuid(1)}`]) {
    await open(path)
    expect(await screen.findByText('Not open yet')).toBeDefined()
    expect(document.body.textContent).not.toMatch(/soʻm|Card 8600|cashier|promo|pay|web/i)
    expect(screen.queryAllByRole('link')).toHaveLength(0)
    expect(screen.queryAllByRole('button')).toHaveLength(0)
    cleanup()
  }
  expect(sent('GET /v1/commerce/offers').every(({ channel }) => channel === 'mini_app')).toBe(true)

  delete window.Telegram
  await open()
  expect(await screen.findByText('Card 8600')).toBeDefined()
})

test('leaves the form when sales are switched off meanwhile', async () => {
  await open(`/purchase/${uuid(1)}`)
  await screen.findByText('150,000 soʻm')
  salesOpen = () => false
  answers['POST /v1/commerce/requests'] = () => refuse(403, 'sales_closed')
  click('Send a request')
  expect(await screen.findByText('Not open yet')).toBeDefined()
  expect(document.body.textContent).not.toContain('soʻm')
})

test('offers to try again, and names a product that is not on sale', async () => {
  const courses = answers['GET /v1/catalog/courses']
  answers['GET /v1/catalog/courses'] = () => refuse(500, 'internal_error')
  await open(`/purchase/${uuid(7)}`)
  await screen.findByRole('alert')
  if (courses) answers['GET /v1/catalog/courses'] = courses
  click('Try again')
  await waitFor(() => expect(screen.getByText('This module is not on sale now')).toBeDefined())
})
