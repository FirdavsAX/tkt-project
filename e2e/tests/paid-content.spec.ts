import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { adminPerson, type Client, call, newMethodist, newPerson, signIn } from '../support/api'
import { type Content, createModule, paidMark } from '../support/content'

/** Requests a student could send past the screens. Nothing paid may come back. */
let admin: Client
let content: Content

test.beforeAll(async () => {
  admin = await signIn(adminPerson)
  content = await createModule(await signIn(await newMethodist(admin)), admin, { title: 'Closed' })
})

const grant = (userId: string, client = admin) =>
  client.try('/v1/commerce/grants', {
    body: { userId, productId: content.productId, reason: 'Paid in cash' },
  })

/** Every way a student reaches the paid content of the module. */
const paidDoors = () => {
  const { lessonIds, fileId, practiceId, mockId, deckId } = content
  return [
    { path: `/v1/catalog/lessons/${lessonIds[0]}/resources/${fileId}/link`, method: 'POST' },
    { path: `/v1/assessment/assessments/${practiceId}/attempts`, method: 'POST' },
    { path: `/v1/assessment/assessments/${mockId}/attempts`, method: 'POST' },
    { path: `/v1/learning/decks/${deckId}`, method: 'GET' },
  ]
}

test('without a grant every paid door is closed and the video is open', async () => {
  const student = await signIn(newPerson('No access'))
  for (const { path, method } of paidDoors()) {
    const answer = await student.try(path, { method })
    expect(answer, path).toMatchObject({
      status: 403,
      json: { error: { code: 'access_required' } },
    })
  }

  const lesson = await student.ok(`/v1/catalog/lessons/${content.lessonIds[0]}`)
  expect(lesson).toMatchObject({ video: { key: 'dQw4w9WgXcQ' }, paidContent: null })

  const module = `moduleId=${content.moduleId}`
  for (const path of [
    '/v1/catalog/courses',
    `/v1/catalog/modules/${content.moduleId}`,
    `/v1/catalog/lessons/${content.lessonIds[0]}`,
    `/v1/assessment/assessments?${module}`,
    `/v1/assessment/assessments/${content.practiceId}`,
    `/v1/assessment/attempts?${module}`,
    `/v1/learning/decks?${module}`,
    '/v1/learning/cards/due',
    '/v1/learning/mistakes',
    '/v1/learning/next-steps',
    '/v1/learning/progress',
  ]) {
    const answer = await student.try(path)
    expect(answer.status, path).toBe(200)
    expect(answer.text, path).not.toContain(paidMark)
  }
})

test('a student cannot open a module for themselves', async () => {
  const student = await signIn(newPerson('Curious'))
  expect((await grant(student.userId, student)).status).toBe(403)
  await admin.ok(`/v1/commerce/products/${content.productId}/price`, {
    method: 'PUT',
    body: { amount: 150_000 },
  })
  const request = await student.ok('/v1/commerce/requests?channel=web', {
    body: { productId: content.productId },
  })
  const confirmed = await student.try(`/v1/commerce/requests/${request.id}/confirm`, {
    method: 'POST',
  })
  expect(confirmed.status).toBe(403)
  expect((await student.ok('/v1/commerce/access')).moduleIds).toEqual([])
})

test('a grant opens every door, and revoking it closes them but keeps the results', async () => {
  const student = await signIn(newPerson('Paid'))
  const given = await grant(student.userId)
  expect(given.status).toBe(201)
  for (const { path, method } of paidDoors()) {
    expect((await student.try(path, { method })).status, path).toBeLessThan(300)
  }

  const practice = await student.ok(`/v1/assessment/assessments/${content.practiceId}`)
  const attemptPath = `/v1/assessment/attempts/${practice.activeAttemptId}`
  expect((await student.try(attemptPath)).text).not.toMatch(/correctOptionKey|because B/)
  await student.ok(`${attemptPath}/submit`, { method: 'POST' })
  expect((await student.try(attemptPath)).text).toContain('because B')

  await admin.ok(`/v1/commerce/grants/${given.json.id}/revoke`, { body: { reason: 'Refund' } })
  for (const { path, method } of paidDoors()) {
    expect((await student.try(path, { method })).status, path).toBe(403)
  }
  expect((await student.try(attemptPath)).status).toBe(403)
  const { attempts } = await student.ok('/v1/assessment/attempts')
  expect(attempts).toContainEqual(
    expect.objectContaining({ id: practice.activeAttemptId, result: expect.anything() }),
  )
})

test('a file opens only through its own unchanged link', async () => {
  const student = await signIn(newPerson('Reader'))
  await grant(student.userId)
  const [door] = paidDoors()
  const { url } = await student.ok(door?.path ?? '', { method: 'POST' })
  expect((await call(url)).text).toContain(paidMark)

  for (const [name, value] of [
    ['signature', '0'.repeat(64)],
    ['expires', '9999999999'],
  ] as const) {
    const changed = new URL(url)
    changed.searchParams.set(name, value)
    const answer = await call(changed.href)
    expect(answer.status, name).toBeGreaterThanOrEqual(400)
    expect(answer.text).not.toContain(paidMark)
  }
  const other = url.replace(content.fileId, randomUUID())
  expect((await call(other)).status).toBeGreaterThanOrEqual(400)
})

test('one student cannot see or change the attempt of another', async () => {
  const [owner, other] = [await signIn(newPerson('Owner')), await signIn(newPerson('Other'))]
  await grant(owner.userId)
  await grant(other.userId)
  const attempt = await owner.ok(`/v1/assessment/assessments/${content.mockId}/attempts`, {
    method: 'POST',
  })
  const path = `/v1/assessment/attempts/${attempt.id}`
  const answers = [{ attemptQuestionId: attempt.questions[0].id, optionKey: 'A' }]
  expect((await other.try(path)).status).toBe(404)
  expect((await other.try(`${path}/answers`, { method: 'PUT', body: { answers } })).status).toBe(
    404,
  )
  expect((await other.try(`${path}/submit`, { method: 'POST' })).status).toBe(404)
})

const openApi = JSON.parse(
  readFileSync(new URL('../../apps/api/openapi.json', import.meta.url), 'utf8'),
) as { paths: Record<string, Record<string, { security?: object[] }>> }

const operations = Object.entries(openApi.paths).flatMap(([path, methods]) =>
  Object.entries(methods).map(([method, { security }]) => ({
    path: path.replaceAll(/\{\w+\}/g, randomUUID()),
    method: method.toUpperCase(),
    isPublic: !security?.length,
  })),
)

const isStaffOnly = ({ path, method }: { path: string; method: string }) =>
  /\/studio\/|^\/v1\/question-bank\/|^\/v1\/identity\/users|audit-log|analytics/.test(path) ||
  /^\/v1\/commerce\/(products|grants|prices|sales-settings|promo-codes)/.test(path) ||
  /^\/v1\/commerce\/requests\/[^/]+\/(confirm|reject)$/.test(path) ||
  (path === '/v1/commerce/requests' && method === 'GET') ||
  (path.startsWith('/v1/operations/issues') && method !== 'POST')

test('a visitor reaches no closed endpoint', async () => {
  const closed = operations.filter(({ isPublic }) => !isPublic)
  expect(closed.length).toBeGreaterThan(80)
  for (const { path, method } of closed) {
    expect((await call(path, { method })).status, `${method} ${path}`).toBe(401)
  }
})

test('a student reaches no staff endpoint', async () => {
  const student = await signIn(newPerson('Student'))
  const staff = operations.filter(isStaffOnly)
  expect(staff.length).toBeGreaterThan(60)
  for (const { path, method } of staff) {
    expect((await student.try(path, { method })).status, `${method} ${path}`).toBe(403)
  }
})
