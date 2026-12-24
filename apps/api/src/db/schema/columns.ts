import { integer, pgEnum, timestamp, uuid } from 'drizzle-orm/pg-core'

export const contentStatus = pgEnum('content_status', ['draft', 'published', 'archived'])

export const id = () => uuid().primaryKey().defaultRandom()

export const instant = () => timestamp({ withTimezone: true })

export const createdAt = () => instant().notNull().defaultNow()

export const updatedAt = () =>
  instant()
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date())

export const position = () => integer().notNull().default(0)
