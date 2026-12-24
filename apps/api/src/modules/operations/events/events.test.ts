import { expect, test } from 'vitest'
import { createTestUser } from '../../../core/testing'
import { schema } from '../../../db'
import { createTestDatabase } from '../../../db/testing'
import { recordEvent } from '.'

test('saves the event with its user, properties and time', async () => {
  const db = await createTestDatabase()
  const { id: userId } = await createTestUser(db, 'student')
  const event = {
    name: 'lesson_completed',
    userId,
    properties: { lessonId: 'lesson', moduleId: 'module' },
  } as const
  await recordEvent(db, event)
  expect(await db.select().from(schema.analyticsEvents)).toMatchObject([
    { ...event, occurredAt: expect.any(Date) },
  ])
})
