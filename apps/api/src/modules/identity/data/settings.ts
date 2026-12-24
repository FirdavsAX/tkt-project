import { eq } from 'drizzle-orm'
import { z } from 'zod'
import type { Database } from '../../../core/database'
import { schema } from '../../../db'
import { type DeviceLimits, defaultDeviceLimits } from '../domain/devices'

const deviceLimitsKey = 'identity.device_limits'

const deviceLimitsSchema = z.object({
  devices: z.int().min(1).default(defaultDeviceLimits.devices),
  activeSessions: z.int().min(1).default(defaultDeviceLimits.activeSessions),
  replacements: z.int().min(0).default(defaultDeviceLimits.replacements),
  replacementWindowDays: z.int().min(1).default(defaultDeviceLimits.replacementWindowDays),
})

/** The app setting wins over the defaults. A broken one must not stop everybody from signing in. */
export async function readDeviceLimits(db: Database): Promise<DeviceLimits> {
  const [row] = await db
    .select({ value: schema.appSettings.value })
    .from(schema.appSettings)
    .where(eq(schema.appSettings.key, deviceLimitsKey))
  if (!row) return defaultDeviceLimits
  const parsed = deviceLimitsSchema.safeParse(row.value)
  if (!parsed.success) console.error(`The setting ${deviceLimitsKey} is not valid`)
  return parsed.data ?? defaultDeviceLimits
}
