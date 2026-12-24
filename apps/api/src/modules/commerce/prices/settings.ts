import {
  type SalesChannel,
  type SalesErrorCode,
  type SalesSettings,
  salesSettingsSchema,
} from '@exam-prep/contracts/commerce-prices'
import { eq } from 'drizzle-orm'
import type { Database } from '../../../core/database'
import { AppError } from '../../../core/errors'
import { schema } from '../../../db'
import { writeAudit } from '../../operations/audit'
import initialSettings from './defaults.json'

const { appSettings } = schema
const settingsKey = 'commerce.sales'

/** The app setting wins over the values the platform starts with. */
export async function readSalesSettings(db: Database): Promise<SalesSettings> {
  const [row] = await db
    .select({ value: appSettings.value })
    .from(appSettings)
    .where(eq(appSettings.key, settingsKey))
  if (!row) return initialSettings
  const parsed = salesSettingsSchema.safeParse(row.value)
  if (parsed.success) return parsed.data
  // Nobody can tell what the admin chose, so the risky switch counts as off.
  console.error(`The setting ${settingsKey} is not valid`)
  return { ...initialSettings, miniAppSalesEnabled: false }
}

export async function saveSalesSettings(
  db: Database,
  adminId: string,
  settings: SalesSettings,
): Promise<SalesSettings> {
  return db.transaction(async (tx) => {
    const change = { value: settings, updatedBy: adminId }
    await tx
      .insert(appSettings)
      .values({ key: settingsKey, ...change })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: { ...change, updatedAt: new Date() },
      })
    // The payment texts may name a person, and audit entries are never deleted.
    const { paymentInstructions: _, paymentContact: __, ...details } = settings
    await writeAudit(tx, {
      actorId: adminId,
      action: 'sales_settings.updated',
      entityType: 'app_setting',
      entityId: settingsKey,
      reason: null,
      details,
    })
    return settings
  })
}

/** The one switch for sales in the Mini App. Every student-facing sales endpoint asks it. */
export const isSalesOpen = (settings: SalesSettings, channel: SalesChannel) =>
  channel === 'web' || settings.miniAppSalesEnabled

export async function requireSalesOpen(db: Database, channel: SalesChannel) {
  const settings = await readSalesSettings(db)
  if (!isSalesOpen(settings, channel)) {
    const code: SalesErrorCode = 'sales_closed'
    throw new AppError(403, code, 'Sales are switched off here')
  }
  return settings
}
