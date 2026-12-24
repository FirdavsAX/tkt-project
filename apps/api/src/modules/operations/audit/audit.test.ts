import { eq } from 'drizzle-orm'
import { beforeAll, expect, test } from 'vitest'
import { createTestUser } from '../../../core/testing'
import { schema } from '../../../db'
import { createTestDatabase, type TestDatabase } from '../../../db/testing'
import { writeAudit } from '.'

let db: TestDatabase
beforeAll(async () => {
  db = await createTestDatabase()
})

const entries = (entityId: string) =>
  db.select().from(schema.auditEntries).where(eq(schema.auditEntries.entityId, entityId))

test('saves who did what, to what and why', async () => {
  const admin = await createTestUser(db, 'admin')
  const entry = {
    actorId: admin.id,
    action: 'role.granted',
    entityType: 'user',
    entityId: 'saved',
    reason: 'New methodist',
    details: { role: 'methodist' },
  } as const
  await writeAudit(db, entry)
  expect(await entries('saved')).toMatchObject([{ ...entry, createdAt: expect.any(Date) }])
})

test('is undone together with the change it describes', async () => {
  const change = db.transaction(async (tx) => {
    await writeAudit(tx, {
      actorId: null,
      action: 'access.granted',
      entityType: 'access_grant',
      entityId: 'undone',
      reason: null,
    })
    throw new Error('The change failed')
  })
  await expect(change).rejects.toThrow('The change failed')
  expect(await entries('undone')).toEqual([])
})
