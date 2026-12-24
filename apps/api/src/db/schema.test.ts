import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { beforeAll, expect, test } from 'vitest'
import { schema } from '.'
import { seed } from './seed/seed'
import { createTestDatabase, type TestDatabase } from './testing'

let db: TestDatabase
let moduleId: string

beforeAll(async () => {
  db = await createTestDatabase()
  await seed(db)
  const [module] = await db.select().from(schema.modules)
  moduleId = one([module]).id
}, 30_000)

function one<T>(rows: (T | undefined)[]): T {
  const [row] = rows
  if (!row) throw new Error('Expected a row')
  return row
}

const UNIQUE = '23505'
const FOREIGN_KEY = '23503'
const CHECK = '23514'
const FINAL_ROW = '23001'

async function expectRejected(query: PromiseLike<unknown>, code: string, constraint?: string) {
  const error = await Promise.resolve(query).then(
    () => undefined,
    (e: Error) => e.cause,
  )
  expect(error).toMatchObject(constraint ? { code, constraint } : { code })
}

const now = () => new Date()
const later = () => new Date(Date.now() + 3_600_000)

const newUser = async () => one(await db.insert(schema.users).values({}).returning())

async function newAssessment(kind: 'practice' | 'mock') {
  const assessment = one(await db.insert(schema.assessments).values({ kind, moduleId }).returning())
  const version = one(
    await db
      .insert(schema.assessmentVersions)
      .values({ assessmentId: assessment.id, versionNumber: 1, title: 'Test', questionCount: 2 })
      .returning(),
  )
  return { kind, assessmentId: assessment.id, assessmentVersionId: version.id }
}

async function newProduct() {
  const product = one(await db.insert(schema.products).values({ name: 'Product' }).returning())
  const price = one(
    await db.insert(schema.prices).values({ productId: product.id, amount: 1000 }).returning(),
  )
  return { productId: product.id, priceId: price.id, listAmount: 1000, finalAmount: 1000 }
}

const newRequest = async (userId: string) =>
  one(
    await db
      .insert(schema.purchaseRequests)
      .values({ ...(await newProduct()), userId, expiresAt: later() })
      .returning(),
  )

test('the seed creates one course with three ordered modules and can run again', async () => {
  await seed(db)
  expect(await db.select().from(schema.courses)).toHaveLength(1)
  const modules = await db.select().from(schema.modules).orderBy(schema.modules.position)
  expect(modules.map((m) => m.slug)).toEqual(['module-1', 'module-2', 'module-3'])
})

test('a student has one active attempt per mock', async () => {
  const user = await newUser()
  const mock = await newAssessment('mock')
  const attempt = one(
    await db
      .insert(schema.attempts)
      .values({ ...mock, userId: user.id })
      .returning(),
  )
  await expectRejected(
    db.insert(schema.attempts).values({ ...mock, userId: user.id }),
    UNIQUE,
    'attempts_one_active_mock',
  )

  const other = await newUser()
  await db.insert(schema.attempts).values({ ...mock, userId: other.id })
  await db
    .update(schema.attempts)
    .set({ status: 'submitted', closedAt: now() })
    .where(eq(schema.attempts.id, attempt.id))
  await db.insert(schema.attempts).values({ ...mock, userId: user.id })
})

test('an attempt cannot claim another kind or a version of another assessment', async () => {
  const user = await newUser()
  const mock = await newAssessment('mock')
  const practice = await newAssessment('practice')
  await expectRejected(
    db.insert(schema.attempts).values({ ...mock, userId: user.id, kind: 'practice' }),
    FOREIGN_KEY,
    'attempts_assessment_fk',
  )
  await expectRejected(
    db.insert(schema.attempts).values({
      ...mock,
      userId: user.id,
      assessmentVersionId: practice.assessmentVersionId,
    }),
    FOREIGN_KEY,
    'attempts_version_fk',
  )
})

test('an attempt has one result, and neither changes after closing', async () => {
  const user = await newUser()
  const mock = await newAssessment('mock')
  const { id } = one(
    await db
      .insert(schema.attempts)
      .values({ ...mock, userId: user.id })
      .returning(),
  )
  const byId = eq(schema.attempts.id, id)
  await db.update(schema.attempts).set({ status: 'expired', closedAt: now() }).where(byId)
  await db.insert(schema.results).values({ attemptId: id, score: 1, maxScore: 2 })

  await expectRejected(
    db.insert(schema.results).values({ attemptId: id, score: 2, maxScore: 2 }),
    UNIQUE,
    'results_pkey',
  )
  await expectRejected(db.update(schema.results).set({ score: 2 }), FINAL_ROW)
  await expectRejected(
    db.update(schema.attempts).set({ status: 'in_progress', closedAt: null }).where(byId),
    FINAL_ROW,
  )
  await expectRejected(db.delete(schema.attempts).where(byId), FINAL_ROW)
})

test('a repeated request is stored once per user, operation and key', async () => {
  const user = await newUser()
  const request = {
    userId: user.id,
    operation: 'attempt.start',
    key: randomUUID(),
    requestHash: 'hash',
    expiresAt: later(),
  }
  await db.insert(schema.idempotencyKeys).values(request)
  await expectRejected(db.insert(schema.idempotencyKeys).values(request), UNIQUE)
  await db.insert(schema.idempotencyKeys).values({ ...request, operation: 'purchase.create' })
  const other = await newUser()
  await db.insert(schema.idempotencyKeys).values({ ...request, userId: other.id })
})

test('a purchase has one open request, one promo redemption and one grant', async () => {
  const user = await newUser()
  const request = await newRequest(user.id)
  const { id: _, ...sameRequest } = request
  await expectRejected(
    db.insert(schema.purchaseRequests).values(sameRequest),
    UNIQUE,
    'purchase_requests_one_open',
  )

  const promo = one(
    await db.insert(schema.promoCodes).values({ code: 'WELCOME', discountPercent: 10 }).returning(),
  )
  const redemption = {
    promoCodeId: promo.id,
    userId: user.id,
    purchaseRequestId: request.id,
    discountPercent: 10,
  }
  await db.insert(schema.promoRedemptions).values(redemption)
  await expectRejected(db.insert(schema.promoRedemptions).values(redemption), UNIQUE)

  const grant = {
    userId: user.id,
    productId: request.productId,
    purchaseRequestId: request.id,
    source: 'manual_payment' as const,
  }
  const { productId } = await newProduct()
  await expectRejected(
    db.insert(schema.accessGrants).values({ ...grant, productId }),
    FOREIGN_KEY,
    'access_grants_request_fk',
  )
  await db.insert(schema.accessGrants).values(grant)
  await expectRejected(db.insert(schema.accessGrants).values(grant), UNIQUE)
})

test('a grant changes only by being revoked and is never deleted', async () => {
  const admin = await newUser()
  const user = await newUser()
  const { productId } = await newProduct()
  const grant = { userId: user.id, productId, source: 'admin' as const, grantedBy: admin.id }
  await expectRejected(
    db.insert(schema.accessGrants).values(grant),
    CHECK,
    'access_grants_source_check',
  )
  const { id } = one(
    await db
      .insert(schema.accessGrants)
      .values({ ...grant, reason: 'Pilot' })
      .returning(),
  )
  await db.insert(schema.grantModules).values({ grantId: id, moduleId })

  const byId = eq(schema.accessGrants.id, id)
  const revocation = {
    status: 'revoked' as const,
    revokedAt: now(),
    revokedBy: admin.id,
    revokeReason: 'Refund',
  }
  await expectRejected(
    db.update(schema.accessGrants).set({ reason: 'Other' }).where(byId),
    FINAL_ROW,
  )
  await expectRejected(
    db
      .update(schema.accessGrants)
      .set({ ...revocation, reason: 'Other' })
      .where(byId),
    FINAL_ROW,
  )
  await db.update(schema.accessGrants).set(revocation).where(byId)
  await expectRejected(
    db.update(schema.accessGrants).set({ revokeReason: 'Other' }).where(byId),
    FINAL_ROW,
  )
  await expectRejected(db.delete(schema.accessGrants).where(byId), FINAL_ROW)
  await expectRejected(
    db.delete(schema.grantModules).where(eq(schema.grantModules.grantId, id)),
    FINAL_ROW,
  )
})

test('a question is published only when complete and with a source, then stays fixed', async () => {
  const question = one(
    await db.insert(schema.questions).values({ type: 'multiple_choice', moduleId }).returning(),
  )
  const topic = one(
    await db.insert(schema.topics).values({ moduleId, title: 'Grammar' }).returning(),
  )
  const version = one(
    await db
      .insert(schema.questionVersions)
      .values({
        questionId: question.id,
        versionNumber: 1,
        prompt: 'Prompt',
        options: [{ key: 'A', text: 'Option' }],
        contentHash: 'hash',
      })
      .returning(),
  )
  const byId = eq(schema.questionVersions.id, version.id)
  const publish = (values: Partial<typeof schema.questionVersions.$inferInsert>) =>
    db
      .update(schema.questionVersions)
      .set({ ...values, publishedAt: now() })
      .where(byId)
  const complete = {
    topicId: topic.id,
    difficulty: 'easy' as const,
    correctOptionKey: 'A',
    explanation: 'Because',
  }

  await expectRejected(publish({ isOriginal: true }), CHECK, 'question_versions_complete_check')
  await expectRejected(publish(complete), CHECK, 'question_versions_source_check')
  await publish({ ...complete, isOriginal: true })
  await expectRejected(
    db.update(schema.questionVersions).set({ prompt: 'Changed' }).where(byId),
    FINAL_ROW,
  )
  await expectRejected(db.delete(schema.questionVersions).where(byId), FINAL_ROW)
})

test('published lesson and assessment versions cannot be edited', async () => {
  const lesson = one(
    await db.insert(schema.lessons).values({ moduleId, masteryPercent: 50 }).returning(),
  )
  await db
    .insert(schema.lessonVersions)
    .values({ lessonId: lesson.id, versionNumber: 1, title: 'Lesson', publishedAt: now() })
  await expectRejected(
    db
      .update(schema.lessonVersions)
      .set({ title: 'Changed' })
      .where(eq(schema.lessonVersions.lessonId, lesson.id)),
    FINAL_ROW,
  )

  const { assessmentVersionId } = await newAssessment('practice')
  const byId = eq(schema.assessmentVersions.id, assessmentVersionId)
  await db.update(schema.assessmentVersions).set({ publishedAt: now() }).where(byId)
  await expectRejected(
    db.update(schema.assessmentVersions).set({ title: 'Changed' }).where(byId),
    FINAL_ROW,
  )
})

test('audit entries cannot be edited or deleted', async () => {
  await db
    .insert(schema.auditEntries)
    .values({ action: 'role.granted', entityType: 'user', entityId: randomUUID() })
  await expectRejected(db.update(schema.auditEntries).set({ reason: 'Changed' }), FINAL_ROW)
  await expectRejected(db.delete(schema.auditEntries), FINAL_ROW)
})
