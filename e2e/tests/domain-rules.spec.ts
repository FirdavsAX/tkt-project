import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import {
  adminPerson,
  type Client,
  call,
  initDataOf,
  newMethodist,
  newPerson,
  signIn,
} from '../support/api'
import { type Content, createModule } from '../support/content'

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')
const modules = 'apps/api/src/modules'
const schema = 'apps/api/src/db/schema.test.ts'
const attempts = `${modules}/assessment/attempts/attempts.test.ts`
const sales = `${modules}/commerce/requests/sales.test.ts`
const access = `${modules}/commerce/access/access.test.ts`
const identity = `${modules}/identity/identity.test.ts`
const paid = 'e2e/tests/paid-content.spec.ts'
const here = 'e2e/tests/domain-rules.spec.ts'

/** The numbered rules of docs/domain-model.md and the tests that hold each of them. */
const proofs: Record<number, [file: string, title: string][]> = {
  1: [
    [schema, 'published lesson and assessment versions cannot be edited'],
    [schema, 'a question is published only when complete and with a source, then stays fixed'],
  ],
  // Attempts use published versions only, and the database refuses to delete those.
  2: [
    [schema, 'a question is published only when complete and with a source, then stays fixed'],
    [attempts, 'editing a question changes neither the open attempt nor the old result'],
  ],
  3: [
    [schema, 'a student has one active attempt per mock'],
    [here, 'starting a mock many times at once gives one attempt'],
  ],
  4: [[schema, 'an attempt has one result, and neither changes after closing']],
  5: [[attempts, 'after the deadline answers are refused and the saved ones are graded']],
  6: [
    [attempts, 'answers are saved, continued and graded, and stay hidden until the attempt closes'],
    [paid, 'a grant opens every door, and revoking it closes them but keeps the results'],
  ],
  7: [[paid, 'without a grant every paid door is closed and the video is open']],
  8: [[`${modules}/learning/progress/progress.test.ts`, 'lessons need no access, order or score']],
  9: [
    [`${modules}/commerce/domain/promo.test.ts`, 'the total and personal limits are never passed'],
    [here, 'many students at once cannot pass the limit of a promo code'],
  ],
  10: [[sales, 'a full discount opens access only when the setting allows it']],
  11: [
    [access, 'revoking closes the module and keeps the record and the progress'],
    [paid, 'a grant opens every door, and revoking it closes them but keeps the results'],
  ],
  12: [
    [identity, 'the second device pauses the first, which can continue'],
    [identity, 'a third device replaces one, three times in thirty days'],
    [here, 'signing in on many devices at once leaves two devices and one session'],
  ],
  13: [
    [schema, 'a repeated request is stored once per user, operation and key'],
    [attempts, 'a repeated start gives the same attempt, even after it was submitted'],
    [sales, 'a product has one open request per student, and a repeat creates nothing'],
    [access, 'a repeated request does not create a second grant'],
    [here, 'confirming a request many times at once opens access once'],
  ],
  14: [
    [
      `${modules}/question-bank/question-bank.test.ts`,
      'a question that is not original needs a source',
    ],
  ],
  15: [
    [here, 'every important admin action is in the audit log'],
    [schema, 'audit entries cannot be edited or deleted'],
  ],
}

test('every domain rule has a test', () => {
  const rules = read('docs/domain-model.md').split('## Doim amal qiladigan qoidalar')[1] ?? ''
  const numbers = [...rules.matchAll(/^(\d+)\. /gm)].map(([, number]) => Number(number))
  expect(numbers.length).toBeGreaterThan(0)
  expect(Object.keys(proofs).map(Number)).toEqual(numbers)
  for (const [file, title] of Object.values(proofs).flat()) {
    expect(read(file), `${file}: ${title}`).toMatch(
      new RegExp(`test\\(\\s*'${title.replaceAll(/[.*+?^$()|[\]\\]/g, '\\$&')}'`),
    )
  }
})

/** The other tests have one connection to the database, so only here do requests really race. */
let admin: Client
let content: Content

test.beforeAll(async () => {
  admin = await signIn(adminPerson)
  content = await createModule(await signIn(await newMethodist(admin)), admin, { title: 'Rules' })
  await admin.ok(`/v1/commerce/products/${content.productId}/price`, {
    method: 'PUT',
    body: { amount: 100_000 },
  })
})

const times = <T>(count: number, work: (index: number) => Promise<T>) =>
  Promise.all(Array.from({ length: count }, (_, index) => work(index)))

const buy = (student: Client, promoCode: string | null = null) =>
  student.try('/v1/commerce/requests?channel=web', {
    body: { productId: content.productId, promoCode },
  })

const auditOf = async (entityId: string): Promise<string[]> => {
  const { items } = await admin.ok(`/v1/operations/audit-log?entityId=${entityId}`)
  return items.map(({ action }: { action: string }) => action)
}

test('starting a mock many times at once gives one attempt', async () => {
  const student = await signIn(newPerson('Impatient'))
  await admin.ok('/v1/commerce/grants', {
    body: { userId: student.userId, productId: content.productId, reason: 'Test' },
  })
  const answers = await times(6, () =>
    student.try(`/v1/assessment/assessments/${content.mockId}/attempts`, { method: 'POST' }),
  )
  expect(answers.map(({ status }) => status).filter((status) => status >= 300)).toEqual([])
  expect(new Set(answers.map(({ json }) => json.id)).size).toBe(1)
  expect((await student.ok('/v1/assessment/attempts')).total).toBe(1)
})

test('confirming a request many times at once opens access once', async () => {
  const student = await signIn(newPerson('Buyer'))
  const sent = await times(4, () => buy(student))
  const created = sent.filter(({ status }) => status < 300)
  expect(created).toHaveLength(1)
  const { id } = created[0]?.json ?? {}
  const answers = await times(4, () =>
    admin.try(`/v1/commerce/requests/${id}/confirm`, { method: 'POST' }),
  )
  expect(answers.map(({ status }) => status).sort()).toEqual([200, 409, 409, 409])
  const { grants } = await admin.ok(`/v1/commerce/grants?userId=${student.userId}`)
  expect(grants).toHaveLength(1)
})

test('many students at once cannot pass the limit of a promo code', async () => {
  const code = `LAST-${randomUUID().slice(0, 8)}`
  await admin.ok('/v1/commerce/promo-codes', {
    body: { code, discountPercent: 20, totalLimit: 2 },
  })
  const students = await times(5, () => signIn(newPerson('Quick')))
  const answers = await Promise.all(students.map((student) => buy(student, code)))
  expect(answers.filter(({ status }) => status < 300)).toHaveLength(2)
  for (const { status, json } of answers.filter((answer) => answer.status >= 300)) {
    expect([status, json.error.code]).toEqual([409, 'promo_used_up'])
  }
})

test('signing in on many devices at once leaves two devices and one session', async () => {
  const person = newPerson('Many phones')
  const student = await signIn(person)
  const answers = await times(5, () =>
    call('/v1/identity/sign-in/mini-app', {
      body: { initData: initDataOf(person), device: { clientId: randomUUID() } },
    }),
  )
  const statuses = answers.map(({ json }) => json.status).sort()
  expect(statuses).toEqual([...Array(4).fill('device_limit'), 'signed_in'])
  const { accessToken } = answers.find(({ json }) => json.status === 'signed_in')?.json ?? {}
  const own = (path: string) => call(`/v1/identity/${path}`, {}, accessToken)
  expect((await own('devices')).json.devices).toHaveLength(2)
  const { sessions } = (await own('sessions')).json
  expect(sessions.filter(({ status }: { status: string }) => status === 'active')).toHaveLength(1)
  // A test is started only on the device in use.
  const start = `/v1/assessment/assessments/${content.mockId}/attempts`
  expect((await student.try(start, { method: 'POST' })).status).toBe(401)
})

test('every important admin action is in the audit log', async () => {
  const student = await signIn(newPerson('Audited'))
  const { userId } = student
  const reason = 'Test'
  const people = `/v1/identity/users/${userId}`
  await admin.ok(`${people}/device-limit/reset`, { body: { reason } })
  await admin.ok(`${people}/roles/grant`, { body: { role: 'methodist', reason } })
  await admin.ok(`${people}/roles/revoke`, { body: { role: 'methodist', reason } })
  expect(await auditOf(userId)).toEqual(['role.revoked', 'role.granted', 'device_limit.reset'])

  const rejected = (await buy(student)).json.id
  await admin.ok(`/v1/commerce/requests/${rejected}/reject`, { body: { reason } })
  expect(await auditOf(rejected)).toEqual(['purchase_request.rejected'])
  const confirmed = (await buy(student)).json.id
  await admin.ok(`/v1/commerce/requests/${confirmed}/confirm`, { method: 'POST' })
  expect(await auditOf(confirmed)).toEqual(['purchase_request.confirmed'])

  const { grants } = await admin.ok(`/v1/commerce/grants?userId=${userId}`)
  await admin.ok(`/v1/commerce/grants/${grants[0].id}/revoke`, { body: { reason } })
  expect(await auditOf(grants[0].id)).toEqual(['access.revoked', 'access.granted'])

  const promo = await admin.ok('/v1/commerce/promo-codes', {
    body: { code: `AUDIT-${randomUUID().slice(0, 8)}`, discountPercent: 10 },
  })
  await admin.ok(`/v1/commerce/promo-codes/${promo.id}`, {
    method: 'PATCH',
    body: { isEnabled: false },
  })
  expect(await auditOf(promo.id)).toEqual(['promo_code.updated', 'promo_code.created'])

  expect(await auditOf(content.productId)).toEqual(['price.changed', 'product.created'])
  expect(await auditOf(content.lessonIds[0] ?? '')).toEqual(['lesson.published'])
  expect(await auditOf(content.questionIds[0] ?? '')).toEqual(['question.published'])
  expect(await auditOf(content.practiceId)).toEqual(['assessment.published'])
  expect(await auditOf(content.deckId)).toEqual(['deck.published'])
})
