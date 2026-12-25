import { readdirSync, readFileSync } from 'node:fs'
import {
  type ChangeNotificationSettings,
  notificationSettingsSchema,
} from '@exam-prep/contracts/notifications'
import { eq } from 'drizzle-orm'
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { notify } from '../../../core/request'
import { apiRoute } from '../../../core/route'
import type { CurrentUser } from '../../../core/services'
import { createTestApp, createTestUser } from '../../../core/testing'
import { schema } from '../../../db'
import { createTestDatabase, type TestDatabase } from '../../../db/testing'
import type { Env } from '../../../env'
import { createRouter } from '../../../module'
import { botMessages, readSettings, saveSettings } from '.'

const env = { TELEGRAM_BOT_TOKEN: '1:secret-token' } as Env
const message = { template: 'access_opened', params: { product: 'Course <1>' } }
const telegram = vi.fn<typeof fetch>()
let db: TestDatabase
let student: CurrentUser
let telegramId = 7_000_000_000n

beforeAll(async () => {
  db = await createTestDatabase()
})
beforeEach(async () => {
  telegram.mockReset().mockImplementation(async () => Response.json({ ok: true }))
  vi.stubGlobal('fetch', telegram)
  student = await createTestUser(db, 'student')
  telegramId += 1n
  await db
    .insert(schema.telegramIdentities)
    .values({ telegramUserId: telegramId, userId: student.id })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const send = (bindings = env) =>
  botMessages.send({ env: bindings, db }, { userId: student.id, ...message })

test.each([
  ['uz-Latn', 'Siz uchun ochildi: Course <1>.'],
  ['en', 'Access is open: Course <1>.'],
  ['uz-Cyrl', 'Сиз учун очилди: Course <1>.'],
] as const)('writes in the language of the account: %s', async (locale, start) => {
  await db.update(schema.users).set({ locale }).where(eq(schema.users.id, student.id))
  await saveSettings(db, student.id, { botAllowed: true })
  await send()
  expect(telegram).toHaveBeenCalledOnce()
  const [url, init] = telegram.mock.calls[0] ?? []
  expect(url).toBe('https://api.telegram.org/bot1:secret-token/sendMessage')
  const body = JSON.parse(String(init?.body))
  expect(body).toEqual({ chat_id: `${telegramId}`, text: expect.stringContaining(start) })
})

test('writes only to students who allowed it', async () => {
  await send()
  await saveSettings(db, student.id, { botAllowed: true })
  await saveSettings(db, student.id, { botAllowed: false })
  await send()
  expect(telegram).not.toHaveBeenCalled()
})

test('stops writing to a student who blocked the bot', async () => {
  await saveSettings(db, student.id, { botAllowed: true })
  telegram.mockImplementation(async () => Response.json({ ok: false }, { status: 403 }))
  await send()
  expect(await readSettings(db, student.id)).toMatchObject({ botAllowed: false })
})

test('a failure keeps the permission and never shows the token', async () => {
  await saveSettings(db, student.id, { botAllowed: true })
  telegram.mockImplementationOnce(async () => Response.json({ ok: false }, { status: 500 }))
  await expect(send()).rejects.toThrow('Telegram answered with status 500')
  telegram.mockRejectedValueOnce(new Error('Failed: bot1:secret-token'))
  const error = await send().catch((reason: Error) => reason)
  expect(error).toEqual(new Error('Telegram could not be reached'))
  expect((error as Error).cause).toBeUndefined()
  expect(await readSettings(db, student.id)).toMatchObject({ botAllowed: true })
})

test('without a bot token nothing is sent', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  await saveSettings(db, student.id, { botAllowed: true })
  await send({} as Env)
  expect(telegram).not.toHaveBeenCalled()
  expect(warn).toHaveBeenCalledOnce()
})

test('an unknown message is an error', async () => {
  const unknown = botMessages.send({ env, db }, { userId: student.id, template: 'toString' })
  await expect(unknown).rejects.toThrow('Unknown message "toString"')
})

test('the main action succeeds when Telegram is down', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  await saveSettings(db, student.id, { botAllowed: true })
  telegram.mockRejectedValue(new Error('down'))
  const routes = createRouter()
  const responses = { 204: { description: 'Done' } }
  routes.openapi(apiRoute({ auth: 'user' }, { method: 'post', path: '/act', responses }), (c) => {
    notify(c, { userId: student.id, ...message })
    return c.body(null, 204)
  })
  const { app } = createTestApp({
    db,
    modules: [{ name: 'sample', routes, jobs: [] }],
    services: { messages: botMessages },
  })
  const headers = { 'x-test-user': JSON.stringify(student) }
  const response = await app.request('/v1/sample/act', { method: 'POST', headers }, env)
  expect(response.status).toBe(204)
  expect(telegram).toHaveBeenCalledOnce()
  expect(log).toHaveBeenCalledOnce()
})

test('every language has the same messages with the same values', () => {
  const folder = new URL('./locales/', import.meta.url)
  const shapes = readdirSync(folder).map((file) => {
    const texts: Record<string, string> = JSON.parse(readFileSync(new URL(file, folder), 'utf8'))
    return Object.entries(texts).map(([key, text]) => [key, text.match(/\{\{\w+\}\}/g)?.sort()])
  })
  expect(shapes).toHaveLength(schema.locale.enumValues.length)
  for (const shape of shapes) expect(shape).toEqual(shapes[0])
})

test('a user reads and changes only their own setting, after signing in', async () => {
  const { request } = createTestApp({ db })
  const path = '/v1/operations/notification-settings'
  const read = async (user: CurrentUser) =>
    notificationSettingsSchema.parse(await (await request(path, { user })).json()).botAllowed
  const change = { method: 'PUT', json: { botAllowed: true } }
  expect((await request(path)).status).toBe(401)
  expect((await request(path, change)).status).toBe(401)

  expect(await read(student)).toBe(false)
  expect((await request(path, { ...change, user: student })).status).toBe(200)
  expect(await read(student)).toBe(true)
  expect(await read(await createTestUser(db, 'student'))).toBe(false)
})

test('reminders start off, change alone and stop together with the bot', async () => {
  const { request } = createTestApp({ db })
  const change = async (json: ChangeNotificationSettings) => {
    const path = '/v1/operations/notification-settings'
    const response = await request(path, { method: 'PUT', user: student, json })
    return notificationSettingsSchema.parse(await response.json())
  }
  expect(await change({ botAllowed: true })).toEqual({ botAllowed: true, remindersEnabled: false })
  const on = { botAllowed: true, remindersEnabled: true }
  expect(await change({ remindersEnabled: true })).toEqual(on)
  expect(await change({ botAllowed: true })).toEqual(on)
  const off = { botAllowed: false, remindersEnabled: false }
  expect(await change({ botAllowed: false })).toEqual(off)
  expect(await change({ botAllowed: true })).toEqual({ botAllowed: true, remindersEnabled: false })
  expect(await change({})).toEqual({ botAllowed: true, remindersEnabled: false })
})
