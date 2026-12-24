import { sql } from 'drizzle-orm'
import {
  bigint,
  check,
  index,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { createdAt, id, instant, updatedAt } from './columns'

export const locale = pgEnum('locale', ['uz-Latn', 'en', 'uz-Cyrl'])
export const role = pgEnum('role', ['student', 'methodist', 'admin'])
export const deviceStatus = pgEnum('device_status', ['active', 'replaced'])
export const sessionStatus = pgEnum('session_status', ['active', 'paused', 'ended'])
export const sessionEndReason = pgEnum('session_end_reason', [
  'signed_out',
  'device_replaced',
  'token_reused',
  'expired',
  'account_deleted',
])

/** Deleting an account clears the name and the Telegram identity. The row and its results stay. */
export const users = pgTable('users', {
  id: id(),
  displayName: text(),
  locale: locale().notNull().default('uz-Latn'),
  /** Self-service device replacements before this moment no longer count towards the limit. */
  deviceLimitResetAt: instant(),
  deletedAt: instant(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
})

/** The student or staff member behind a row. */
export const userRef = () => uuid().references(() => users.id)

export const telegramIdentities = pgTable('telegram_identities', {
  telegramUserId: bigint({ mode: 'bigint' }).primaryKey(),
  userId: userRef().notNull().unique(),
  createdAt: createdAt(),
})

export const userRoles = pgTable(
  'user_roles',
  {
    userId: userRef().notNull(),
    role: role().notNull(),
    grantedBy: userRef(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.role] })],
)

/**
 * The device and active session limits are settings and apply to students only, so the identity
 * module enforces them while it holds a lock on the user row.
 */
export const devices = pgTable(
  'devices',
  {
    id: id(),
    userId: userRef().notNull(),
    /** Random ID created by the app, not a hardware fingerprint. */
    clientId: uuid().notNull(),
    label: text(),
    status: deviceStatus().notNull().default('active'),
    lastSeenAt: instant().notNull().defaultNow(),
    replacedAt: instant(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('devices_active_client_unique')
      .on(t.userId, t.clientId)
      .where(sql`${t.status} = 'active'`),
    check(
      'devices_replaced_at_check',
      sql`(${t.status} = 'replaced') = (${t.replacedAt} is not null)`,
    ),
  ],
)

export const deviceReplacements = pgTable(
  'device_replacements',
  {
    id: id(),
    userId: userRef().notNull(),
    oldDeviceId: uuid()
      .notNull()
      .unique()
      .references(() => devices.id),
    newDeviceId: uuid()
      .notNull()
      .unique()
      .references(() => devices.id),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.userId, t.createdAt)],
)

export const sessions = pgTable(
  'sessions',
  {
    id: id(),
    userId: userRef().notNull(),
    /** Empty for staff, who have no device limit. */
    deviceId: uuid().references(() => devices.id),
    status: sessionStatus().notNull().default('active'),
    /** Hash of the only refresh token that is still valid. Any other token of this session is reuse. */
    refreshTokenHash: text().notNull().unique(),
    refreshedAt: instant().notNull().defaultNow(),
    expiresAt: instant().notNull(),
    endedAt: instant(),
    endReason: sessionEndReason(),
    createdAt: createdAt(),
  },
  (t) => [
    index().on(t.userId, t.status),
    index().on(t.deviceId),
    check(
      'sessions_ended_check',
      sql`(${t.status} = 'ended') = (${t.endedAt} is not null) and (${t.endedAt} is null) = (${t.endReason} is null)`,
    ),
  ],
)
