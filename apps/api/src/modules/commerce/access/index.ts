import type {
  AccessErrorCode,
  AccessGrant,
  CreateGrant,
} from '@exam-prep/contracts/commerce-access'
import { and, desc, eq, isNull, type SQL } from 'drizzle-orm'
import type { Context } from 'hono'
import type { Database } from '../../../core/database'
import { AppError } from '../../../core/errors'
import { afterResponse, notify } from '../../../core/request'
import type { AccessPolicy } from '../../../core/services'
import { schema } from '../../../db'
import type { AppEnv } from '../../../module'
import { writeAudit } from '../../operations/audit'
import { recordEvent } from '../../operations/events'
import { moduleIdList } from '../products'

const { accessGrants, grantModules, modules, productModules, products, users } = schema

const refuse = (status: 404 | 409, code: AccessErrorCode, message: string) =>
  new AppError(status, code, message)

/** The real check behind `requireModuleAccess`. Reads grants, never the product's current content. */
export const accessPolicy: AccessPolicy = {
  async openModuleIds(db, userId) {
    const rows = await db
      .selectDistinct({ moduleId: grantModules.moduleId })
      .from(grantModules)
      .innerJoin(accessGrants, eq(accessGrants.id, grantModules.grantId))
      .where(and(eq(accessGrants.userId, userId), eq(accessGrants.status, 'active')))
    return new Set(rows.map((row) => row.moduleId))
  },
}

async function selectGrants(db: Database, where: SQL): Promise<AccessGrant[]> {
  const rows = await db
    .select({ grant: accessGrants, productName: products.name, moduleIds: moduleIdList })
    .from(accessGrants)
    .innerJoin(products, eq(products.id, accessGrants.productId))
    .leftJoin(grantModules, eq(grantModules.grantId, accessGrants.id))
    .leftJoin(modules, eq(modules.id, grantModules.moduleId))
    .where(where)
    .groupBy(accessGrants.id, products.id)
    .orderBy(desc(accessGrants.grantedAt), accessGrants.id)
  return rows.map(({ grant: { purchaseRequestId: _, ...grant }, productName, moduleIds }) => ({
    ...grant,
    productName,
    moduleIds,
    grantedAt: grant.grantedAt.toISOString(),
    revokedAt: grant.revokedAt?.toISOString() ?? null,
  }))
}

/** Every grant the user ever had, newest first. */
export const listGrants = (db: Database, userId: string) =>
  selectGrants(db, eq(accessGrants.userId, userId))

async function getGrant(db: Database, id: string) {
  const [grant] = await selectGrants(db, eq(accessGrants.id, id))
  if (!grant) throw refuse(404, 'grant_not_found', 'No such grant')
  return grant
}

type NewGrant = { userId: string; productId: string } & (
  | { source: 'admin'; grantedBy: string; reason: string }
  | {
      source: 'manual_payment' | 'promo_code'
      purchaseRequestId: string
      /** Null when a promo code opens access without an admin. */
      grantedBy: string | null
      reason: string | null
    }
)

/**
 * Opens the product's current modules and writes the audit entry. Pass the transaction of the
 * decision that caused it, then call `announceAccess`. One purchase request gets one grant: the
 * database refuses a second.
 */
export async function grantAccess(tx: Database, input: NewGrant): Promise<AccessGrant> {
  const [saved] = await tx.insert(accessGrants).values(input).returning({ id: accessGrants.id })
  if (!saved) throw new Error('The grant was not saved')
  const opened = await tx
    .select({ moduleId: productModules.moduleId })
    .from(productModules)
    .where(eq(productModules.productId, input.productId))
  if (opened.length === 0) {
    throw refuse(409, 'product_has_no_modules', 'The product opens no modules')
  }
  await tx.insert(grantModules).values(opened.map((row) => ({ grantId: saved.id, ...row })))

  const grant = await getGrant(tx, saved.id)
  await writeAudit(tx, {
    actorId: input.grantedBy,
    action: 'access.granted',
    entityType: 'access_grant',
    entityId: grant.id,
    reason: input.reason,
    details: {
      userId: grant.userId,
      productId: grant.productId,
      moduleIds: grant.moduleIds,
      source: grant.source,
      ...('purchaseRequestId' in input && { purchaseRequestId: input.purchaseRequestId }),
    },
  })
  return grant
}

/** An admin opens access without a purchase. Refused when it would open nothing new. */
export async function grantByAdmin(
  tx: Database,
  adminId: string,
  { userId, productId, reason }: CreateGrant,
): Promise<AccessGrant> {
  // The lock makes two admins granting to one user wait for each other.
  const [user] = await tx
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, userId), isNull(users.deletedAt)))
    .for('no key update')
  if (!user) throw refuse(404, 'user_not_found', 'No such user')

  const [product] = await tx
    .select({ id: products.id })
    .from(products)
    .where(eq(products.id, productId))
  if (!product) throw refuse(404, 'product_not_found', 'No such product')

  const alreadyOpen = await accessPolicy.openModuleIds(tx, userId)
  const grant = await grantAccess(tx, {
    userId,
    productId,
    source: 'admin',
    grantedBy: adminId,
    reason,
  })
  // Throwing undoes the grant above, which knows exactly which modules it opened.
  if (grant.moduleIds.every((id) => alreadyOpen.has(id))) {
    throw refuse(409, 'access_already_open', 'The user already has every module of the product')
  }
  return grant
}

/** Closes paid content only. Progress and results belong to other modules and stay. */
export async function revokeAccess(
  db: Database,
  adminId: string,
  grantId: string,
  reason: string,
): Promise<AccessGrant> {
  return db.transaction(async (tx) => {
    const revoked = await tx
      .update(accessGrants)
      .set({ status: 'revoked', revokedBy: adminId, revokedAt: new Date(), revokeReason: reason })
      .where(and(eq(accessGrants.id, grantId), eq(accessGrants.status, 'active')))
      .returning({ id: accessGrants.id })
    const grant = await getGrant(tx, grantId)
    if (revoked.length === 0) {
      throw refuse(409, 'grant_already_revoked', 'The grant is already revoked')
    }
    await writeAudit(tx, {
      actorId: adminId,
      action: 'access.revoked',
      entityType: 'access_grant',
      entityId: grant.id,
      reason,
      details: { userId: grant.userId, productId: grant.productId, moduleIds: grant.moduleIds },
    })
    return grant
  })
}

/** Tells the student and the dashboard, after the response. */
export function announceAccess(c: Context<AppEnv>, grant: AccessGrant) {
  const { db } = c.var
  const { userId, productId, productName } = grant
  notify(c, { userId, template: 'access_opened', params: { product: productName } })
  afterResponse(c, () =>
    recordEvent(db, { name: 'access_opened', userId, properties: { productId } }),
  )
}
