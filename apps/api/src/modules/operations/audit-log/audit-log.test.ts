import { auditLogSchema } from '@exam-prep/contracts/audit-log'
import { eq } from 'drizzle-orm'
import { beforeAll, expect, test } from 'vitest'
import type { CurrentUser } from '../../../core/services'
import { createTestApp, createTestUser } from '../../../core/testing'
import { schema } from '../../../db'
import { createTestDatabase, type TestDatabase } from '../../../db/testing'
import { writeAudit } from '../audit'

const path = '/v1/operations/audit-log'
let db: TestDatabase
let request: ReturnType<typeof createTestApp>['request']
let admin: CurrentUser

beforeAll(async () => {
  db = await createTestDatabase()
  request = createTestApp({ db }).request
  admin = await createTestUser(db, 'admin')
  await db.update(schema.users).set({ displayName: 'Admin' }).where(eq(schema.users.id, admin.id))
  const entry = { entityType: 'access_grant', reason: 'Paid', details: { days: 1 } }
  await writeAudit(db, { ...entry, actorId: admin.id, action: 'access.granted', entityId: 'a' })
  await writeAudit(db, { ...entry, actorId: null, action: 'access.granted', entityId: 'b' })
  await writeAudit(db, { ...entry, actorId: admin.id, action: 'access.revoked', entityId: 'a' })
})

const read = async (query = '') =>
  auditLogSchema.parse(await (await request(`${path}${query}`, { user: admin })).json())
const summary = (log: Awaited<ReturnType<typeof read>>) =>
  log.items.map(({ action, entityId }) => `${action} ${entityId}`)

test('an admin sees who did what, when and why, newest first', async () => {
  const log = await read()
  expect(summary(log)).toEqual(['access.revoked a', 'access.granted b', 'access.granted a'])
  expect(log.items[0]).toMatchObject({
    actor: { id: admin.id, name: 'Admin' },
    entityType: 'access_grant',
    reason: 'Paid',
    details: { days: 1 },
    createdAt: expect.any(String),
  })
  expect(log.items[1]?.actor).toBeNull()
})

test('the log has filters and pages', async () => {
  expect(summary(await read(`?actorId=${admin.id}&action=access.granted`))).toEqual([
    'access.granted a',
  ])
  expect(summary(await read('?entityType=access_grant&entityId=b'))).toEqual(['access.granted b'])
  const first = await read('?limit=2')
  const rest = await read(`?limit=2&cursor=${first.nextCursor}`)
  expect([...summary(first), ...summary(rest)]).toHaveLength(3)
  expect(rest.nextCursor).toBeNull()
})

test('nobody but an admin reads the log', async () => {
  expect((await request(path)).status).toBe(401)
  for (const role of ['student', 'methodist'] as const) {
    expect((await request(path, { user: await createTestUser(db, role) })).status).toBe(403)
  }
})

test('an entry cannot be changed or deleted, by the API or in the database', async () => {
  const [entry] = (await read()).items
  for (const method of ['PUT', 'PATCH', 'DELETE']) {
    for (const target of [path, `${path}/${entry?.id}`]) {
      expect((await request(target, { method, user: admin })).status).toBe(404)
    }
  }
  await expect(db.update(schema.auditEntries).set({ reason: 'Other' })).rejects.toThrow()
  await expect(db.delete(schema.auditEntries)).rejects.toThrow()
  expect((await read()).items).toHaveLength(3)
})
