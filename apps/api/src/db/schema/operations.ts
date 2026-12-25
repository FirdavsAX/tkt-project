import { sql } from 'drizzle-orm'
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  uuid,
} from 'drizzle-orm/pg-core'
import { lessonVersions } from './catalog'
import { createdAt, id, instant, updatedAt } from './columns'
import { userRef } from './identity'
import { questionVersions } from './question-bank'

export const issueStatus = pgEnum('issue_status', ['new', 'in_progress', 'resolved', 'rejected'])

export const notificationSettings = pgTable('notification_settings', {
  userId: userRef().primaryKey(),
  /** Telegram lets the bot write only after the student allows it. */
  botAllowed: boolean().notNull().default(false),
  remindersEnabled: boolean().notNull().default(false),
  /** The student's calendar day of the last reminder, so a second one never leaves that day. */
  lastRemindedOn: date({ mode: 'string' }),
  updatedAt: updatedAt(),
})

export const issueReports = pgTable(
  'issue_reports',
  {
    id: id(),
    userId: userRef().notNull(),
    lessonVersionId: uuid().references(() => lessonVersions.id),
    questionVersionId: uuid().references(() => questionVersions.id),
    message: text().notNull(),
    status: issueStatus().notNull().default('new'),
    handledBy: userRef(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index().on(t.status, t.createdAt),
    index().on(t.userId),
    check(
      'issue_reports_target_check',
      sql`num_nonnulls(${t.lessonVersionId}, ${t.questionVersionId}) = 1`,
    ),
  ],
)

export const analyticsEvents = pgTable(
  'analytics_events',
  {
    id: bigint({ mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    userId: userRef(),
    name: text().notNull(),
    properties: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    occurredAt: instant().notNull().defaultNow(),
  },
  (t) => [index().on(t.name, t.occurredAt), index().on(t.userId, t.occurredAt)],
)

/** Append only: the database rejects updates and deletes. */
export const auditEntries = pgTable(
  'audit_entries',
  {
    id: bigint({ mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    /** Empty when the system acted. */
    actorId: userRef(),
    action: text().notNull(),
    entityType: text().notNull(),
    entityId: text().notNull(),
    reason: text(),
    details: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.entityType, t.entityId), index().on(t.createdAt)],
)

/** Values staff change without a release: limits, payment instructions, the sales switch. */
export const appSettings = pgTable('app_settings', {
  key: text().primaryKey(),
  value: jsonb().notNull(),
  updatedBy: userRef(),
  updatedAt: updatedAt(),
})

/**
 * Written in the same transaction as the change it protects. A repeated request hits the primary
 * key and gets the stored response instead of doing the work again.
 */
export const idempotencyKeys = pgTable(
  'idempotency_keys',
  {
    userId: userRef().notNull(),
    operation: text().notNull(),
    key: text().notNull(),
    requestHash: text().notNull(),
    responseStatus: integer(),
    responseBody: jsonb(),
    expiresAt: instant().notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.operation, t.key] }), index().on(t.expiresAt)],
)
