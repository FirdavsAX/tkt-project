import type { Achievements } from '@exam-prep/contracts/learning-achievements'
import { and, eq } from 'drizzle-orm'
import { beforeAll, beforeEach, expect, test } from 'vitest'
import type { CurrentUser } from '../../../core/services'
import { createTestApp, createTestUser } from '../../../core/testing'
import { schema } from '../../../db'
import { seed } from '../../../db/seed/seed'
import { createTestDatabase, type TestDatabase } from '../../../db/testing'
import { countReview, readStudyDays } from '.'

const now = new Date('2026-12-25T10:00:00Z')
const earlier = new Date('2026-12-25T09:00:00Z')
const yesterday = new Date('2026-12-24T10:00:00Z')

let db: TestDatabase
let request: ReturnType<typeof createTestApp>['request']
let student: CurrentUser
let cardIds: string[]

beforeAll(async () => {
  db = await createTestDatabase()
  await seed(db)
  const [module] = await db.select({ id: schema.modules.id }).from(schema.modules).limit(1)
  const moduleId = module?.id ?? ''
  const [deck] = await db
    .insert(schema.decks)
    .values({ moduleId, title: 'Deck', status: 'published' })
    .returning()
  const deckId = deck?.id ?? ''
  const cards = Array.from({ length: 10 }, (_, index) => ({
    deckId,
    front: `${index}`,
    back: 'Back',
  }))
  cardIds = (await db.insert(schema.cards).values(cards).returning()).map(({ id }) => id)
  const access = { openModuleIds: async () => new Set([moduleId]) }
  request = createTestApp({ db, services: { access } }).request
}, 30_000)
beforeEach(async () => {
  student = await createTestUser(db, 'student')
})

const path = '/v1/learning/achievements'
const read = async (user = student) => {
  const response = await request(path, { user })
  expect(response.status).toBe(200)
  return (await response.json()) as Achievements
}
const review = async (cardId: string | undefined, key: string = crypto.randomUUID()) => {
  const response = await request(`/v1/learning/cards/${cardId}/reviews`, {
    user: student,
    json: { rating: 'again' },
    headers: { 'idempotency-key': key },
  })
  expect(response.status).toBe(200)
}

test('a guest is refused, and opening the app counts nothing', async () => {
  expect((await request(path)).status).toBe(401)
  await read()
  const { streak, badges } = await read()
  expect(streak).toMatchObject({ current: 0, best: 0, cardsToday: 0, cardGoal: 10 })
  expect(streak.week.every(({ isCounted }) => !isCounted)).toBe(true)
  expect(badges.every(({ value, earnedAt }) => value === 0 && earnedAt === null)).toBe(true)
})

test('ten different cards make the day count, repeating one card does not', async () => {
  const key = crypto.randomUUID()
  await review(cardIds[0], key)
  await review(cardIds[0], key)
  for (const id of cardIds.slice(0, 9)) await review(id)
  await review(cardIds[0])
  expect((await read()).streak).toMatchObject({ current: 0, cardsToday: 9 })

  await review(cardIds[9])
  const { streak, badges } = await read()
  expect(streak).toMatchObject({ current: 1, best: 1, cardsToday: 10 })
  expect(streak.week.at(-1)?.isCounted).toBe(true)
  expect(badges.find(({ code }) => code === 'cards')).toMatchObject({ value: 10, goal: 100 })
  expect((await read(await createTestUser(db, 'student'))).streak.current).toBe(0)
})

test('a card counts again the next day', async () => {
  const count = (lastReviewedAt: Date | null) =>
    countReview(db, student.id, { lastReviewedAt, now })
  await count(null)
  await count(earlier)
  await count(yesterday)
  const [day] = await db
    .select()
    .from(schema.streakDays)
    .where(and(eq(schema.streakDays.userId, student.id), eq(schema.streakDays.day, '2026-12-25')))
  expect(day).toMatchObject({ cardsReviewed: 2, qualifiedAt: null })
})

test('the day a card goal was reached stays counted at its first time', async () => {
  for (let card = 0; card < 10; card++) {
    await countReview(db, student.id, { lastReviewedAt: null, now: earlier })
  }
  await countReview(db, student.id, { lastReviewedAt: null, now })
  const [day] = await db
    .select()
    .from(schema.streakDays)
    .where(eq(schema.streakDays.userId, student.id))
  expect(day).toMatchObject({ cardsReviewed: 11, qualifiedAt: earlier })
  expect(await readStudyDays(db, [student.id])).toEqual(
    new Map([[student.id, new Set(['2026-12-25'])]]),
  )
})

test('an earned badge stays and keeps its first date', async () => {
  const days = Array.from({ length: 7 }, (_, index) => ({
    userId: student.id,
    day: `2026-11-0${index + 1}`,
    cardsReviewed: 10,
    qualifiedAt: now,
  }))
  await db.insert(schema.streakDays).values(days)
  const weekBadge = async () => (await read()).badges.find(({ code }) => code === 'streak_week')
  const badge = await weekBadge()
  expect(badge).toMatchObject({ value: 7, earnedAt: expect.any(String) })
  await db.delete(schema.streakDays).where(eq(schema.streakDays.userId, student.id))
  expect(await weekBadge()).toEqual(badge)
})
