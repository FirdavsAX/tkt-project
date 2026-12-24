import type { SessionList } from '@exam-prep/contracts/identity'
import { and, desc, eq, gt } from 'drizzle-orm'
import type { Database } from '../../core/database'
import { notFound } from '../../core/errors'
import type { Authenticate } from '../../core/services'
import { schema } from '../../db'
import type { Env } from '../../env'
import { writeAudit } from '../operations/audit'
import { lockUser, readRoles, toSignedInUser } from './data/accounts'
import {
  endSessions,
  openSessions,
  pauseOtherSessions,
  sessionExpiry,
  touchDevice,
} from './data/sessions'
import { hasDeviceLimits } from './domain/devices'
import type { OpenedSession } from './sign-in'
import { createRefreshToken, hashRefreshToken, readToken, refreshTokenSession } from './tokens'

const { devices, sessions, userRoles } = schema

/** The real check behind every endpoint that needs a signed-in user. */
export const authenticate: Authenticate = async (c, { checkSession }) => {
  const [, token] = c.req.header('authorization')?.match(/^Bearer (\S+)$/i) ?? []
  const claims = token ? await readToken(c.env, 'access', token) : null
  if (!claims) return null
  if (!checkSession) return { id: claims.sub, roles: claims.roles, sessionId: claims.sid }

  // Roles come from the database too, so a role that was just taken away is refused at once.
  const rows = await c.var.db
    .select({ role: userRoles.role })
    .from(sessions)
    .leftJoin(userRoles, eq(userRoles.userId, sessions.userId))
    .where(
      and(
        eq(sessions.id, claims.sid),
        eq(sessions.userId, claims.sub),
        eq(sessions.status, 'active'),
        gt(sessions.expiresAt, new Date()),
      ),
    )
  if (rows.length === 0) return null
  const roles = rows.flatMap((row) => row.role ?? [])
  return { id: claims.sub, roles, sessionId: claims.sid }
}

export type RefreshOutcome =
  { status: 'refreshed'; session: OpenedSession } | { status: 'paused' } | { status: 'ended' }

/**
 * Exchanges a refresh token for the next one. A paused session goes on only with `resume`, which
 * pauses the others. Outcomes are returned, not thrown, because ending a session must be saved.
 */
export async function refreshSession(
  env: Env,
  db: Database,
  token: string,
  { resume }: { resume: boolean },
): Promise<RefreshOutcome> {
  const sessionId = await refreshTokenSession(env, token)
  if (!sessionId) return { status: 'ended' }
  const isThis = eq(sessions.id, sessionId)

  return db.transaction(async (tx) => {
    const [owner] = await tx.select({ userId: sessions.userId }).from(sessions).where(isThis)
    const user = owner && (await lockUser(tx, owner.userId))
    // Read again: the session may have changed while this request waited for the lock.
    const [session] = await tx.select().from(sessions).where(isThis).for('update')
    if (!user || !session || session.status === 'ended') return { status: 'ended' }

    if (session.refreshTokenHash !== (await hashRefreshToken(token))) {
      await endSessions(tx, 'token_reused', isThis)
      await writeAudit(tx, {
        actorId: null,
        action: 'session.token_reused',
        entityType: 'session',
        entityId: sessionId,
        reason: null,
        details: { userId: user.id },
      })
      return { status: 'ended' }
    }
    if (session.expiresAt <= new Date()) {
      await endSessions(tx, 'expired', isThis)
      return { status: 'ended' }
    }
    if (session.status === 'paused' && !resume) return { status: 'paused' }

    const roles = await readRoles(tx, user.id)
    const refreshToken = await createRefreshToken(env, sessionId)
    await tx
      .update(sessions)
      .set({
        status: 'active',
        refreshTokenHash: await hashRefreshToken(refreshToken),
        refreshedAt: new Date(),
        expiresAt: sessionExpiry(),
      })
      .where(isThis)
    if (session.deviceId) await touchDevice(tx, session.deviceId)
    if (hasDeviceLimits(roles)) await pauseOtherSessions(tx, user.id, sessionId)
    return {
      status: 'refreshed',
      session: { sessionId, refreshToken, user: toSignedInUser(user, roles) },
    }
  })
}

/** Works with any token of the session, so signing out never fails. */
export async function signOut(env: Env, db: Database, token: string) {
  const sessionId = await refreshTokenSession(env, token)
  if (sessionId) await endSessions(db, 'signed_out', eq(sessions.id, sessionId))
}

export async function listSessions(
  db: Database,
  user: { id: string; sessionId: string },
): Promise<SessionList> {
  const rows = await db
    .select({ session: sessions, deviceLabel: devices.label })
    .from(sessions)
    .leftJoin(devices, eq(devices.id, sessions.deviceId))
    .where(openSessions(user.id))
    .orderBy(desc(sessions.refreshedAt), sessions.id)
  return {
    sessions: rows.map(({ session, deviceLabel }) => ({
      id: session.id,
      status: session.status === 'paused' ? 'paused' : 'active',
      isCurrent: session.id === user.sessionId,
      deviceLabel,
      lastUsedAt: session.refreshedAt.toISOString(),
      createdAt: session.createdAt.toISOString(),
    })),
  }
}

/** Closes one of the user's own sessions. Another user's session looks missing. */
export async function closeSession(db: Database, userId: string, sessionId: string) {
  await db.transaction(async (tx) => {
    await lockUser(tx, userId)
    const own = and(openSessions(userId), eq(sessions.id, sessionId))
    const [session] = await tx.select({ id: sessions.id }).from(sessions).where(own)
    if (!session) throw notFound()
    await endSessions(tx, 'signed_out', own)
  })
}
