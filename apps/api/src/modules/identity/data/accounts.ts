import type { SignedInUser } from '@exam-prep/contracts/identity'
import { and, eq, isNull, sql } from 'drizzle-orm'
import type { Database } from '../../../core/database'
import type { Role } from '../../../core/services'
import { schema } from '../../../db'
import { writeAudit } from '../../operations/audit'
import type { TelegramUser } from '../domain/init-data'

const { telegramIdentities, userRoles, users } = schema

export type UserRow = typeof users.$inferSelect

/**
 * Every change to a user's sessions, devices or roles first takes this lock, so the limits hold when
 * two devices act at once. Returns nothing for a deleted account.
 */
export async function lockUser(tx: Database, userId: string): Promise<UserRow | undefined> {
  const [user] = await tx
    .select()
    .from(users)
    .where(and(eq(users.id, userId), isNull(users.deletedAt)))
    .for('update')
  return user
}

export async function readRoles(db: Database, userId: string): Promise<Role[]> {
  const rows = await db
    .select({ role: userRoles.role })
    .from(userRoles)
    .where(eq(userRoles.userId, userId))
    .orderBy(userRoles.role)
  return rows.map((row) => row.role)
}

export async function readUser(db: Database, userId: string): Promise<UserRow | undefined> {
  const [user] = await db
    .select()
    .from(users)
    .where(and(eq(users.id, userId), isNull(users.deletedAt)))
  return user
}

export const toSignedInUser = (user: UserRow, roles: Role[]): SignedInUser => ({
  id: user.id,
  name: user.displayName ?? '',
  roles,
  language: user.locale,
})

/** Finds the account of a Telegram user or creates it. Both ways of signing in end here. */
export async function findOrCreateUser(
  tx: Database,
  telegramUser: TelegramUser,
  { language, isFirstAdmin }: { language: UserRow['locale'] | undefined; isFirstAdmin: boolean },
): Promise<{ userId: string; isNew: boolean }> {
  // Two first sign-ins at once must not create two accounts.
  await tx.execute(sql`select pg_advisory_xact_lock(${telegramUser.id.toString()}::bigint)`)
  const [identity] = await tx
    .select({ userId: telegramIdentities.userId })
    .from(telegramIdentities)
    .where(eq(telegramIdentities.telegramUserId, telegramUser.id))

  let userId = identity?.userId
  if (userId) {
    await tx.update(users).set({ displayName: telegramUser.name }).where(eq(users.id, userId))
  } else {
    const [user] = await tx
      .insert(users)
      .values({ displayName: telegramUser.name, ...(language && { locale: language }) })
      .returning({ id: users.id })
    if (!user) throw new Error('The user was not saved')
    userId = user.id
    await tx.insert(telegramIdentities).values({ telegramUserId: telegramUser.id, userId })
    await tx.insert(userRoles).values({ userId, role: 'student' })
  }

  if (isFirstAdmin) {
    const granted = await tx
      .insert(userRoles)
      .values({ userId, role: 'admin' })
      .onConflictDoNothing()
      .returning({ role: userRoles.role })
    if (granted.length > 0) {
      await writeAudit(tx, {
        actorId: null,
        action: 'role.granted',
        entityType: 'user',
        entityId: userId,
        reason: 'First admin in the server settings',
        details: { role: 'admin' },
      })
    }
  }
  return { userId, isNew: !identity }
}
