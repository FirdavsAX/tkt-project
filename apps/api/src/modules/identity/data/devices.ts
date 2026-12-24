import type { DeviceList } from '@exam-prep/contracts/identity'
import { and, asc, eq } from 'drizzle-orm'
import type { Database } from '../../../core/database'
import type { Role } from '../../../core/services'
import { schema } from '../../../db'
import { hasDeviceLimits, replacementAllowance } from '../domain/devices'
import type { UserRow } from './accounts'
import { readDeviceLimits } from './settings'

const { deviceReplacements, devices } = schema

export const activeDevices = (db: Database, userId: string) =>
  db
    .select()
    .from(devices)
    .where(and(eq(devices.userId, userId), eq(devices.status, 'active')))
    .orderBy(asc(devices.createdAt), asc(devices.id))

/** The registered devices of a user and, for a student, what the limits still allow. */
export async function readDeviceList(
  db: Database,
  user: UserRow,
  roles: Role[],
): Promise<DeviceList> {
  const rows = await activeDevices(db, user.id)
  const list = rows.map((device) => ({
    id: device.id,
    label: device.label,
    lastSeenAt: device.lastSeenAt.toISOString(),
    createdAt: device.createdAt.toISOString(),
  }))
  if (!hasDeviceLimits(roles)) return { devices: list, limits: null }

  const limits = await readDeviceLimits(db)
  const replacements = await db
    .select({ createdAt: deviceReplacements.createdAt })
    .from(deviceReplacements)
    .where(eq(deviceReplacements.userId, user.id))
  const { left, nextAt } = replacementAllowance(
    replacements.map((row) => row.createdAt),
    { limits, resetAt: user.deviceLimitResetAt, now: new Date() },
  )
  return {
    devices: list,
    limits: {
      devices: limits.devices,
      replacementsLeft: left,
      nextReplacementAt: nextAt?.toISOString() ?? null,
    },
  }
}
