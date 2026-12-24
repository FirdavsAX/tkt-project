// @vitest-environment jsdom
import { createTestApp } from '@exam-prep/app-core/testing'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { routes } from './routes'

const localeFiles = import.meta.glob('../../locales/*/*.json', { eager: true, import: 'default' })
const id = (last: number) => `00000000-0000-4000-8000-00000000000${last}`
const date = '2026-12-20T10:00:00.000Z'
const self = id(1)
const student = {
  id: id(2),
  name: 'Aziza',
  roles: ['student'],
  language: 'en',
  telegramUserId: '777',
  createdAt: date,
}
const details = {
  ...student,
  devices: [],
  limits: { devices: 2, replacementsLeft: 0, nextReplacementAt: date },
}
const grant = {
  id: id(3),
  userId: student.id,
  productId: id(4),
  productName: 'First module',
  moduleIds: [id(5)],
  source: 'admin',
  reason: 'Pilot',
  grantedBy: self,
  grantedAt: date,
  status: 'active',
  revokedBy: null,
  revokedAt: null,
  revokeReason: null,
}
const product = { id: id(4), name: 'First module', description: null, position: 0 }

type Sent = { request: string; key: string | null; body: unknown }
let sent: Sent[]
let read: string[]
let answers: Record<string, () => Response>

// jsdom has no modal dialogs.
HTMLDialogElement.prototype.showModal = function () {
  this.open = true
}
HTMLDialogElement.prototype.close = function () {
  this.open = false
}

const failure = (status: number, code: string) =>
  Response.json({ error: { code, message: code } }, { status })

beforeEach(() => {
  sent = []
  read = []
  answers = {
    [`GET /v1/identity/users/${student.id}`]: () => Response.json(details),
    'GET /v1/commerce/grants': () => Response.json({ grants: [] }),
    'GET /v1/commerce/products': () =>
      Response.json({ products: [{ ...product, isActive: false, moduleIds: [id(5)] }] }),
  }
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    const request = `${init.method} ${path.split('?')[0]}`
    if (init.method === 'GET') read.push(path)
    else {
      const key = new Headers(init.headers).get('idempotency-key')
      sent.push({ request, key, body: JSON.parse(String(init.body)) })
    }
    return answers[request]?.() ?? failure(500, 'internal_error')
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

async function open(path: string) {
  const { element, router } = await createTestApp({
    shell: null,
    sections: [],
    features: routes.map((route) => ({ ...route, handle: { bare: true } })),
    localeFiles,
    sessionSource: { load: async () => ({ id: self, name: 'Admin', roles: ['admin'] }) },
    path,
  })
  render(element)
  return router
}
const openStudent = () => open(`/admin/users/${student.id}`)
const click = async (name: string) => fireEvent.click(await screen.findByRole('button', { name }))
const dialog = () => within(screen.getByRole('dialog'))
const confirm = (name: string) => fireEvent.click(dialog().getByRole('button', { name }))
const giveReason = (value: string) =>
  fireEvent.change(dialog().getByRole('textbox', { name: /Reason/ }), { target: { value } })

test('finds users and loads the next page', async () => {
  const other = { ...student, id: id(8), name: 'Bobur' }
  answers['GET /v1/identity/users'] = () =>
    read.at(-1)?.includes('offset=1')
      ? Response.json({ users: [other], hasMore: false })
      : Response.json({ users: [student], hasMore: true })
  const router = await open('/admin?role=methodist')
  expect((await screen.findByRole('link', { name: 'Aziza' })).getAttribute('href')).toBe(
    `/admin/users/${student.id}`,
  )
  expect(read).toEqual(['/v1/identity/users?role=methodist&offset=0'])
  await click('Show more')
  expect(await screen.findByRole('link', { name: 'Bobur' })).toBeDefined()
  expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull()

  fireEvent.change(screen.getByRole('searchbox'), { target: { value: ' 777 ' } })
  await click('Find')
  await waitFor(() => expect(router.state.location.search).toBe('?search=777&role=methodist'))
})

test('grants access with a reason and retries with the same key', async () => {
  await openStudent()
  await click('Grant access')
  await dialog().findByRole('option', { name: 'First module (not on sale)' })
  confirm('Grant access')
  expect(dialog().getByText('Choose a product first.')).toBeDefined()
  expect(dialog().getByText('Write a reason.')).toBeDefined()
  expect(sent).toEqual([])

  fireEvent.change(dialog().getByRole('combobox'), { target: { value: product.id } })
  giveReason(' Pilot ')
  confirm('Grant access')
  expect((await dialog().findByRole('alert')).textContent).toContain('was not completed')
  answers['POST /v1/commerce/grants'] = () => {
    answers['GET /v1/commerce/grants'] = () => Response.json({ grants: [grant] })
    return Response.json(grant, { status: 201 })
  }
  confirm('Grant access')
  expect(await screen.findByText('Access was granted')).toBeDefined()
  expect(await screen.findByText('First module')).toBeDefined()
  expect(sent.map(({ body }) => body)).toEqual(
    Array(2).fill({ userId: student.id, productId: product.id, reason: 'Pilot' }),
  )
  expect(sent[0]?.key).toBeTruthy()
  expect(sent[1]?.key).toBe(sent[0]?.key)
})

test('revokes access and explains a refusal', async () => {
  answers['GET /v1/commerce/grants'] = () => Response.json({ grants: [grant] })
  answers[`POST /v1/commerce/grants/${grant.id}/revoke`] = () =>
    failure(409, 'grant_already_revoked')
  await openStudent()
  await click('Revoke access')
  confirm('Revoke access')
  expect(sent).toEqual([])
  giveReason('Refund')
  confirm('Revoke access')
  expect(await dialog().findByText('This access is already revoked.')).toBeDefined()
  expect(sent).toMatchObject([{ body: { reason: 'Refund' } }])
})

test('gives a role and resets the device limit', async () => {
  answers[`POST /v1/identity/users/${student.id}/roles/grant`] = () => {
    const changed = { ...details, roles: ['student', 'methodist'] }
    answers[`GET /v1/identity/users/${student.id}`] = () => Response.json(changed)
    return Response.json(changed)
  }
  answers[`POST /v1/identity/users/${student.id}/device-limit/reset`] = () => Response.json(details)
  await openStudent()
  await click('Give the Methodist role')
  giveReason('New colleague')
  confirm('Give the Methodist role')
  expect(await screen.findByRole('button', { name: 'Take the Methodist role' })).toBeDefined()

  await click('Reset the limit')
  giveReason('Lost phone')
  confirm('Reset the limit')
  expect(await screen.findByText('The limit was reset')).toBeDefined()
  expect(sent.map(({ body }) => body)).toEqual([
    { role: 'methodist', reason: 'New colleague' },
    { reason: 'Lost phone' },
  ])
})

test('admins cannot take the admin role from themselves', async () => {
  answers[`GET /v1/identity/users/${self}`] = () =>
    Response.json({ ...details, id: self, roles: ['student', 'admin'], devices: [], limits: null })
  await open(`/admin/users/${self}`)
  expect(await screen.findByText('You cannot take this role from yourself')).toBeDefined()
  expect(screen.queryByRole('button', { name: 'Take the Administrator role' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Reset the limit' })).toBeNull()
})

test('says when the account no longer exists', async () => {
  answers[`GET /v1/identity/users/${student.id}`] = () => failure(404, 'not_found')
  await openStudent()
  expect(await screen.findByText('The user was not found')).toBeDefined()
})

test('shows the audit log, filters it and names unknown actions by their code', async () => {
  const entry = {
    id: 9,
    actor: { id: self, name: 'Admin' },
    action: 'access.granted',
    entityType: 'access_grant',
    entityId: grant.id,
    reason: 'Pilot',
    details: { userId: student.id },
    createdAt: date,
  }
  const items = [
    entry,
    { ...entry, id: 8, actor: null, action: 'future.action', entityType: 'thing', details: {} },
  ]
  answers['GET /v1/operations/audit-log'] = () => Response.json({ items, nextCursor: null })
  await open(`/admin/audit?actorId=${self}`)
  expect(await screen.findByRole('rowheader', { name: 'Access granted' })).toBeDefined()
  expect(screen.getByRole('rowheader', { name: 'future.action' })).toBeDefined()
  expect(screen.getByRole('cell', { name: 'System' })).toBeDefined()
  expect(screen.getByRole('link', { name: 'User' }).getAttribute('href')).toBe(
    `/admin/users/${student.id}`,
  )
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'role.granted' } })
  await waitFor(() =>
    expect(read.at(-1)).toBe(`/v1/operations/audit-log?actorId=${self}&action=role.granted`),
  )
})
