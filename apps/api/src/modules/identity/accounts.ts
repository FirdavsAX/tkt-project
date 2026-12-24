import type {
  AccountDetails,
  AccountList,
  AccountQuery,
  StaffRole,
} from '@exam-prep/contracts/identity'
import { and, desc, eq, exists, ilike, inArray, isNull, or, sql } from 'drizzle-orm'
import type { Database } from '../../core/database'
import { notFound, unauthenticated } from '../../core/errors'
import { schema } from '../../db'
import { writeAudit } from '../operations/audit'
import { lockUser, readRoles, readUser, toSignedInUser, type UserRow } from './data/accounts'
import { readDeviceList } from './data/devices'
import { endSessions } from './data/sessions'
import { hasDeviceLimits } from './domain/devices'
import { identityError } from './errors'

const { devices, sessions, telegramIdentities, userRoles, users } = schema

export async function readProfile(db: Database, userId: string) {
  const user = await readUser(db, userId)
  if (!user) throw unauthenticated()
  return toSignedInUser(user, await readRoles(db, userId))
}

export async function changeLanguage(db: Database, userId: string, locale: UserRow['locale']) {
  await db.update(users).set({ locale }).where(eq(users.id, userId))
  return readProfile(db, userId)
}

export async function readOwnDevices(db: Database, userId: string) {
  const user = await readUser(db, userId)
  if (!user) throw unauthenticated()
  return readDeviceList(db, user, await readRoles(db, userId))
}

/**
 * Clears everything that says who the user was. The row and the results stay without a name, and
 * the same Telegram user starts again with a new account.
 */
export async function deleteAccount(db: Database, userId: string) {
  await db.transaction(async (tx) => {
    if (!(await lockUser(tx, userId))) throw unauthenticated()
    await endSessions(tx, 'account_deleted', eq(sessions.userId, userId))
    await tx.delete(telegramIdentities).where(eq(telegramIdentities.userId, userId))
    await tx.delete(userRoles).where(eq(userRoles.userId, userId))
    await tx.update(devices).set({ label: null }).where(eq(devices.userId, userId))
    await tx
      .update(users)
      .set({ displayName: null, deletedAt: new Date() })
      .where(eq(users.id, userId))
    await writeAudit(tx, {
      actorId: userId,
      action: 'account.deleted',
      entityType: 'user',
      entityId: userId,
      reason: null,
    })
  })
}

export async function listAccounts(
  db: Database,
  { search, role, limit, offset }: AccountQuery,
): Promise<AccountList> {
  const hasRole = (name: NonNullable<typeof role>) =>
    exists(
      db
        .select({ role: userRoles.role })
        .from(userRoles)
        .where(and(eq(userRoles.userId, users.id), eq(userRoles.role, name))),
    )
  const matches = (text: string) =>
    or(
      ilike(users.displayName, `%${text.replaceAll(/[\\%_]/g, '\\$&')}%`),
      eq(sql`${telegramIdentities.telegramUserId}::text`, text),
    )
  const rows = await db
    .select({ user: users, telegramUserId: telegramIdentities.telegramUserId })
    .from(users)
    .innerJoin(telegramIdentities, eq(telegramIdentities.userId, users.id))
    .where(
      and(isNull(users.deletedAt), search ? matches(search) : undefined, role && hasRole(role)),
    )
    .orderBy(desc(users.createdAt), users.id)
    .limit(limit + 1)
    .offset(offset)

  const page = rows.slice(0, limit)
  const roles = await db
    .select({ userId: userRoles.userId, role: userRoles.role })
    .from(userRoles)
    .where(
      inArray(
        userRoles.userId,
        page.map((row) => row.user.id),
      ),
    )
    .orderBy(userRoles.role)
  return {
    users: page.map(({ user, telegramUserId }) => ({
      ...toSignedInUser(
        user,
        roles.filter((row) => row.userId === user.id).map((row) => row.role),
      ),
      telegramUserId: telegramUserId.toString(),
      createdAt: user.createdAt.toISOString(),
    })),
    hasMore: rows.length > limit,
  }
}

export async function readAccount(db: Database, userId: string): Promise<AccountDetails> {
  const [row] = await db
    .select({ user: users, telegramUserId: telegramIdentities.telegramUserId })
    .from(users)
    .innerJoin(telegramIdentities, eq(telegramIdentities.userId, users.id))
    .where(and(eq(users.id, userId), isNull(users.deletedAt)))
  if (!row) throw notFound()
  const roles = await readRoles(db, userId)
  return {
    ...toSignedInUser(row.user, roles),
    telegramUserId: row.telegramUserId.toString(),
    createdAt: row.user.createdAt.toISOString(),
    ...(await readDeviceList(db, row.user, roles)),
  }
}

interface AdminAction {
  actorId: string
  userId: string
  reason: string
}

/** Repeating it changes nothing and leaves no second audit entry. */
export async function grantRole(
  db: Database,
  { actorId, userId, reason, role }: AdminAction & { role: StaffRole },
) {
  await db.transaction(async (tx) => {
    if (!(await lockUser(tx, userId))) throw notFound()
    const granted = await tx
      .insert(userRoles)
      .values({ userId, role, grantedBy: actorId })
      .onConflictDoNothing()
      .returning({ role: userRoles.role })
    if (granted.length === 0) return
    await writeAudit(tx, {
      actorId,
      action: 'role.granted',
      entityType: 'user',
      entityId: userId,
      reason,
      details: { role },
    })
  })
}

export async function revokeRole(
  db: Database,
  { actorId, userId, reason, role }: AdminAction & { role: StaffRole },
) {
  // Otherwise the last admin could lock everybody out of the admin section.
  if (role === 'admin' && userId === actorId) throw identityError('own_admin_role')
  await db.transaction(async (tx) => {
    if (!(await lockUser(tx, userId))) throw notFound()
    const revoked = await tx
      .delete(userRoles)
      .where(and(eq(userRoles.userId, userId), eq(userRoles.role, role)))
      .returning({ role: userRoles.role })
    if (revoked.length === 0) return
    // Staff sessions have no device, so a student could keep them outside the limits.
    if (hasDeviceLimits(await readRoles(tx, userId))) {
      await endSessions(
        tx,
        'signed_out',
        and(eq(sessions.userId, userId), isNull(sessions.deviceId)),
      )
    }
    await writeAudit(tx, {
      actorId,
      action: 'role.revoked',
      entityType: 'user',
      entityId: userId,
      reason,
      details: { role },
    })
  })
}

/** Earlier replacements stop counting. Their records stay. */
export async function resetDeviceLimit(db: Database, { actorId, userId, reason }: AdminAction) {
  await db.transaction(async (tx) => {
    if (!(await lockUser(tx, userId))) throw notFound()
    // The database clock, because it also stamps the replacements.
    await tx.update(users).set({ deviceLimitResetAt: sql`now()` }).where(eq(users.id, userId))
    await writeAudit(tx, {
      actorId,
      action: 'device_limit.reset',
      entityType: 'user',
      entityId: userId,
      reason,
    })
  })
}
