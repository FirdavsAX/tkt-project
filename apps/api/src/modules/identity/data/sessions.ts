import { and, eq, gt, inArray, ne, type SQL } from 'drizzle-orm'
import type { Database } from '../../../core/database'
import { schema } from '../../../db'
import { sessionsToPause } from '../domain/devices'
import { hashRefreshToken, refreshTokenSeconds } from '../tokens'
import { readDeviceLimits } from './settings'

const { devices, sessions } = schema

export type SessionEndReason = NonNullable<(typeof sessions.$inferSelect)['endReason']>

export const sessionExpiry = () => new Date(Date.now() + refreshTokenSeconds * 1000)

/** Sessions that can still be used, now or after `resume`. */
export const openSessions = (userId: string) =>
  and(eq(sessions.userId, userId), ne(sessions.status, 'ended'), gt(sessions.expiresAt, new Date()))

/** Ends the matching sessions that are not over yet. */
export async function endSessions(tx: Database, reason: SessionEndReason, where: SQL | undefined) {
  await tx
    .update(sessions)
    .set({ status: 'ended', endedAt: new Date(), endReason: reason })
    .where(and(ne(sessions.status, 'ended'), where))
}

export async function insertSession(
  tx: Database,
  session: { id: string; userId: string; deviceId: string | null; refreshToken: string },
) {
  const { refreshToken, ...ids } = session
  await tx.insert(sessions).values({
    ...ids,
    refreshTokenHash: await hashRefreshToken(refreshToken),
    refreshedAt: new Date(),
    expiresAt: sessionExpiry(),
  })
}

/** Pauses a student's other sessions as the limit asks. Needs the lock on the user. */
export async function pauseOtherSessions(tx: Database, userId: string, currentId: string) {
  const { activeSessions } = await readDeviceLimits(tx)
  const active = await tx
    .select({ id: sessions.id, refreshedAt: sessions.refreshedAt })
    .from(sessions)
    .where(and(openSessions(userId), eq(sessions.status, 'active')))
  const paused = sessionsToPause(active, currentId, activeSessions)
  if (paused.length > 0) {
    await tx.update(sessions).set({ status: 'paused' }).where(inArray(sessions.id, paused))
  }
}

export async function touchDevice(tx: Database, deviceId: string, label?: string) {
  await tx
    .update(devices)
    .set({ lastSeenAt: new Date(), ...(label && { label }) })
    .where(eq(devices.id, deviceId))
}
