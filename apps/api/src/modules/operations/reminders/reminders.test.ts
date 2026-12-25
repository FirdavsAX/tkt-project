import { eq } from 'drizzle-orm'
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { createTestUser } from '../../../core/testing'
import { schema } from '../../../db'
import { createTestDatabase, type TestDatabase } from '../../../db/testing'
import type { Env } from '../../../env'
import { jobs } from '../jobs'
import { saveSettings } from '../notifications'
import { sendReminders } from '.'

const env = { TELEGRAM_BOT_TOKEN: '1:secret-token' } as Env
const evening = new Date('2026-12-25T14:00:00Z')
const nextEvening = new Date('2026-12-26T14:00:00Z')
const telegram = vi.fn<typeof fetch>()
let db: TestDatabase
let lastTelegramId = 7_000_000_000n

beforeAll(async () => {
  db = await createTestDatabase()
})
beforeEach(async () => {
  await db.delete(schema.notificationSettings)
  telegram.mockReset().mockImplementation(async () => Response.json({ ok: true }))
  vi.stubGlobal('fetch', telegram)
})
afterEach(() => {
  vi.unstubAllGlobals()
})

async function newStudent(settings = { botAllowed: true, remindersEnabled: true }) {
  const { id: userId } = await createTestUser(db, 'student')
  lastTelegramId += 1n
  await db.insert(schema.telegramIdentities).values({ telegramUserId: lastTelegramId, userId })
  await db.update(schema.users).set({ locale: 'en' }).where(eq(schema.users.id, userId))
  await saveSettings(db, userId, settings)
  return { userId, chatId: `${lastTelegramId}` }
}
const studied = (userId: string, ...days: string[]) =>
  db
    .insert(schema.streakDays)
    .values(days.map((day) => ({ userId, day, cardsReviewed: 10, qualifiedAt: evening })))
const sent = () =>
  telegram.mock.calls.map(([, init]) => JSON.parse(String(init?.body)) as Record<string, string>)

test('writes only to students who turned reminders on', async () => {
  const { chatId } = await newStudent()
  await newStudent({ botAllowed: true, remindersEnabled: false })
  await newStudent({ botAllowed: false, remindersEnabled: true })
  const { userId: deleted } = await newStudent()
  await db.update(schema.users).set({ deletedAt: evening }).where(eq(schema.users.id, deleted))
  await sendReminders(env, db, evening)
  expect(sent()).toEqual([
    { chat_id: chatId, text: expect.stringContaining('You have not studied today yet') },
  ])
})

test('leaves alone a student who has studied today, and names a streak that can go on', async () => {
  await studied((await newStudent()).userId, '2026-12-25')
  const { userId, chatId } = await newStudent()
  await studied(userId, '2026-12-23', '2026-12-24')
  await sendReminders(env, db, evening)
  expect(sent()).toEqual([{ chat_id: chatId, text: expect.stringContaining('Days in a row: 2.') }])
})

test('never writes twice in one day, also after a failure or when two runs meet', async () => {
  await newStudent()
  telegram.mockImplementationOnce(async () => Response.json({ ok: false }, { status: 500 }))
  await expect(sendReminders(env, db, evening)).rejects.toThrow('1 reminders were not sent')
  await sendReminders(env, db, evening)
  expect(telegram).toHaveBeenCalledOnce()

  await Promise.all([sendReminders(env, db, nextEvening), sendReminders(env, db, nextEvening)])
  expect(telegram).toHaveBeenCalledTimes(2)
})

test('one failure does not stop the others, and a full group leaves the rest for the next run', async () => {
  for (let student = 0; student < 42; student++) await newStudent()
  telegram.mockRejectedValueOnce(new Error('down'))
  await expect(sendReminders(env, db, evening)).rejects.toThrow('1 reminders were not sent')
  expect(telegram).toHaveBeenCalledTimes(40)
  await sendReminders(env, db, evening)
  expect(new Set(sent().map(({ chat_id }) => chat_id)).size).toBe(42)
  expect(telegram).toHaveBeenCalledTimes(42)
})

test('runs in the evening in Tashkent', () => {
  const job = jobs.find(({ name }) => name === 'send-study-reminders')
  const hours = Array.from({ length: 24 }, (_, hour) => hour).filter((hour) =>
    job?.isDue(new Date(Date.UTC(2026, 11, 25, hour))),
  )
  expect(hours).toEqual([14, 15, 16])
})
