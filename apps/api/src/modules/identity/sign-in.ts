import type { SignedInUser } from '@exam-prep/contracts/identity'
import { and, eq } from 'drizzle-orm'
import type { Database } from '../../core/database'
import { notFound } from '../../core/errors'
import { schema } from '../../db'
import type { Env } from '../../env'
import {
  findOrCreateUser,
  lockUser,
  readRoles,
  toSignedInUser,
  type UserRow,
} from './data/accounts'
import { readDeviceList } from './data/devices'
import { endSessions, insertSession, pauseOtherSessions, touchDevice } from './data/sessions'
import { hasDeviceLimits } from './domain/devices'
import type { TelegramUser } from './domain/init-data'
import { identityError } from './errors'
import { createRefreshToken } from './tokens'

const { deviceReplacements, devices, sessions } = schema

export interface DeviceInput {
  clientId: string
  label?: string | undefined
}

export interface OpenedSession {
  sessionId: string
  refreshToken: string
  user: SignedInUser
}

export type SignInOutcome =
  | { status: 'signed_in'; session: OpenedSession }
  | { status: 'device_limit'; userId: string; list: Awaited<ReturnType<typeof readDeviceList>> }

/** Signs in a user Telegram has vouched for, creating the account on the first visit. */
export async function signIn(
  env: Env,
  db: Database,
  telegramUser: TelegramUser,
  { device, language }: { device: DeviceInput; language?: UserRow['locale'] | undefined },
): Promise<{ outcome: SignInOutcome; isNew: boolean }> {
  return db.transaction(async (tx) => {
    const { userId, isNew } = await findOrCreateUser(tx, telegramUser, {
      language,
      isFirstAdmin: env.FIRST_ADMIN_TELEGRAM_ID === telegramUser.id.toString(),
    })
    return { outcome: await openSession(env, tx, userId, device), isNew }
  })
}

/** Finishes a sign-in that stopped at the device limit by giving up one registered device. */
export const signInReplacingDevice = (
  env: Env,
  db: Database,
  { userId, device, oldDeviceId }: { userId: string; device: DeviceInput; oldDeviceId: string },
): Promise<SignInOutcome> =>
  db.transaction(async (tx) => openSession(env, tx, userId, device, oldDeviceId))

async function openSession(
  env: Env,
  tx: Database,
  userId: string,
  device: DeviceInput,
  oldDeviceId?: string,
): Promise<SignInOutcome> {
  const user = await lockUser(tx, userId)
  if (!user) throw identityError('sign_in_invalid')
  const roles = await readRoles(tx, userId)
  const limited = hasDeviceLimits(roles)

  let deviceId: string | null = null
  if (limited) {
    deviceId = await registerDevice(tx, user, device, oldDeviceId)
    if (!deviceId) {
      return { status: 'device_limit', userId, list: await readDeviceList(tx, user, roles) }
    }
    // The new sign-in takes the place of the earlier one on the same device.
    await endSessions(tx, 'signed_out', eq(sessions.deviceId, deviceId))
  }

  const sessionId = crypto.randomUUID()
  const refreshToken = await createRefreshToken(env, sessionId)
  await insertSession(tx, { id: sessionId, userId, deviceId, refreshToken })
  if (limited) await pauseOtherSessions(tx, userId, sessionId)
  return {
    status: 'signed_in',
    session: { sessionId, refreshToken, user: toSignedInUser(user, roles) },
  }
}

/** Returns null when the student is at the limit and has not chosen a device to replace. */
async function registerDevice(
  tx: Database,
  user: UserRow,
  { clientId, label }: DeviceInput,
  oldDeviceId: string | undefined,
): Promise<string | null> {
  const [known] = await tx
    .select({ id: devices.id })
    .from(devices)
    .where(
      and(
        eq(devices.userId, user.id),
        eq(devices.clientId, clientId),
        eq(devices.status, 'active'),
      ),
    )
  if (known) {
    await touchDevice(tx, known.id, label)
    return known.id
  }

  const { devices: registered, limits } = await readDeviceList(tx, user, ['student'])
  const replaces = limits !== null && registered.length >= limits.devices
  if (replaces) {
    if (!oldDeviceId) return null
    if (!registered.some((device) => device.id === oldDeviceId)) throw notFound()
    if (limits.replacementsLeft === 0) throw identityError('device_replacement_limit')
  }

  const [added] = await tx
    .insert(devices)
    .values({ userId: user.id, clientId, label: label ?? null })
    .returning({ id: devices.id })
  if (!added) throw new Error('The device was not saved')
  if (replaces && oldDeviceId) {
    await tx
      .update(devices)
      .set({ status: 'replaced', replacedAt: new Date() })
      .where(eq(devices.id, oldDeviceId))
    await tx
      .insert(deviceReplacements)
      .values({ userId: user.id, oldDeviceId, newDeviceId: added.id })
    await endSessions(tx, 'device_replaced', eq(sessions.deviceId, oldDeviceId))
  }
  return added.id
}
