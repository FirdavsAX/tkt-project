import type { AccessGrant } from '@exam-prep/contracts/commerce-access'
import type { SalesChannel, SalesSettings } from '@exam-prep/contracts/commerce-prices'
import type {
  CreatePurchase,
  OwnPurchases,
  PurchaseErrorCode,
  PurchaseQuery,
  PurchaseRequest,
  Quote,
  StaffPurchase,
  StaffPurchaseList,
} from '@exam-prep/contracts/commerce-requests'
import { and, desc, eq, inArray, isNull, lte, type SQL } from 'drizzle-orm'
import type { Database } from '../../../core/database'
import { AppError } from '../../../core/errors'
import { schema } from '../../../db'
import { writeAudit } from '../../operations/audit'
import { accessPolicy, grantAccess } from '../access'
import { discountedAmount } from '../domain/promo'
import { getOffer } from '../prices'
import { isSalesOpen, readSalesSettings, requireSalesOpen } from '../prices/settings'
import { findUsablePromo, reservePromo, settlePromos } from '../promo'

const { products, promoCodes, promoRedemptions, purchaseRequests, users } = schema

const dayMs = 24 * 60 * 60 * 1000

const refuse = (status: 404 | 409, code: PurchaseErrorCode, message: string) =>
  new AppError(status, code, message)

const selectRequests = (db: Database, where: SQL | undefined) =>
  db
    .select({
      request: purchaseRequests,
      productName: products.name,
      userName: users.displayName,
      promoCode: promoCodes.code,
      discountPercent: promoRedemptions.discountPercent,
    })
    .from(purchaseRequests)
    .innerJoin(products, eq(products.id, purchaseRequests.productId))
    .innerJoin(users, eq(users.id, purchaseRequests.userId))
    .leftJoin(promoRedemptions, eq(promoRedemptions.purchaseRequestId, purchaseRequests.id))
    .leftJoin(promoCodes, eq(promoCodes.id, promoRedemptions.promoCodeId))
    .where(where)
    .orderBy(desc(purchaseRequests.createdAt), purchaseRequests.id)

type RequestRow = Awaited<ReturnType<typeof selectRequests>>[number]

/** What the student sees: not which admin decided. */
const toOwn = ({ request, productName, promoCode, discountPercent }: RequestRow) =>
  ({
    id: request.id,
    productId: request.productId,
    productName,
    listAmount: request.listAmount,
    finalAmount: request.finalAmount,
    promoCode,
    discountPercent,
    status: request.status,
    decisionReason: request.decisionReason,
    expiresAt: request.expiresAt.toISOString(),
    closedAt: request.closedAt?.toISOString() ?? null,
    createdAt: request.createdAt.toISOString(),
  }) satisfies PurchaseRequest

const toStaff = (row: RequestRow): StaffPurchase => ({
  ...toOwn(row),
  userId: row.request.userId,
  userName: row.userName,
  decidedBy: row.request.decidedBy,
})

async function getRequest(db: Database, where: SQL | undefined) {
  const [row] = await selectRequests(db, where)
  if (!row) throw refuse(404, 'request_not_found', 'No such request')
  return row
}

/**
 * Closes requests nobody paid in time and gives their promo codes back. Everything that reads or
 * changes requests calls it first, so the daily job only catches what nobody has looked at.
 */
export async function closeExpiredRequests(db: Database) {
  await db.transaction(async (tx) => {
    const now = new Date()
    // Rows that somebody is deciding on right now are left to them.
    const overdue = tx
      .select({ id: purchaseRequests.id })
      .from(purchaseRequests)
      .where(and(eq(purchaseRequests.status, 'open'), lte(purchaseRequests.expiresAt, now)))
      .for('update', { skipLocked: true })
    const closed = await tx
      .update(purchaseRequests)
      .set({ status: 'expired', closedAt: now })
      .where(inArray(purchaseRequests.id, overdue))
      .returning({ id: purchaseRequests.id })
    await settlePromos(
      tx,
      closed.map((row) => row.id),
      'returned',
    )
  })
}

/** The lock makes everything that could open access for one student happen in turn. */
async function lockBuyer(tx: Database, userId: string) {
  const [user] = await tx
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, userId), isNull(users.deletedAt)))
    .for('no key update')
  if (!user) throw refuse(404, 'user_not_found', 'No such user')
}

async function refuseIfOpen(db: Database, userId: string, moduleIds: string[]) {
  const open = await accessPolicy.openModuleIds(db, userId)
  if (moduleIds.every((id) => open.has(id))) {
    throw refuse(409, 'access_already_open', 'The user already has every module of the product')
  }
}

/** The one place that decides what a purchase costs. */
async function pricePurchase(
  db: Database,
  userId: string,
  { productId, promoCode }: CreatePurchase,
  settings: SalesSettings,
  { lock }: { lock: boolean },
) {
  const offer = await getOffer(db, productId)
  await refuseIfOpen(db, userId, offer.moduleIds)
  const promo =
    promoCode === null
      ? null
      : await findUsablePromo(db, promoCode, { userId, moduleIds: offer.moduleIds, lock })
  const finalAmount = promo ? discountedAmount(offer.amount, promo.discountPercent) : offer.amount
  return {
    offer,
    promo,
    finalAmount,
    opensAccess: finalAmount === 0 && settings.freeCodeOpensAccess,
  }
}

export async function quotePurchase(
  db: Database,
  userId: string,
  channel: SalesChannel,
  input: CreatePurchase,
): Promise<Quote> {
  const settings = await requireSalesOpen(db, channel)
  await closeExpiredRequests(db)
  const priced = await pricePurchase(db, userId, input, settings, { lock: false })
  return {
    listAmount: priced.offer.amount,
    discountPercent: priced.promo?.discountPercent ?? null,
    finalAmount: priced.finalAmount,
    opensAccess: priced.opensAccess,
  }
}

type Decision =
  | { status: 'confirmed'; decidedBy: string | null }
  | { status: 'rejected'; decidedBy: string; decisionReason: string }
  | { status: 'cancelled' }

/** Only one decision wins: the others find the request closed. */
async function closeRequest(tx: Database, id: string, decision: Decision) {
  const [closed] = await tx
    .update(purchaseRequests)
    .set({ ...decision, closedAt: new Date() })
    .where(and(eq(purchaseRequests.id, id), eq(purchaseRequests.status, 'open')))
    .returning()
  if (!closed) throw refuse(409, 'request_closed', 'The request is already closed')
  await settlePromos(tx, [id], decision.status === 'confirmed' ? 'used' : 'returned')
  return closed
}

/** `adminId` is null when a full discount opens access by itself. */
async function confirm(tx: Database, id: string, adminId: string | null): Promise<AccessGrant> {
  const closed = await closeRequest(tx, id, { status: 'confirmed', decidedBy: adminId })
  await writeAudit(tx, {
    actorId: adminId,
    action: 'purchase_request.confirmed',
    entityType: 'purchase_request',
    entityId: id,
    reason: null,
    details: {
      userId: closed.userId,
      productId: closed.productId,
      finalAmount: closed.finalAmount,
    },
  })
  return grantAccess(tx, {
    userId: closed.userId,
    productId: closed.productId,
    source: closed.finalAmount === 0 ? 'promo_code' : 'manual_payment',
    purchaseRequestId: id,
    grantedBy: adminId,
    reason: null,
  })
}

/** Fixes the price and reserves the promo code. The grant is null unless access opened at once. */
export async function createRequest(
  tx: Database,
  userId: string,
  channel: SalesChannel,
  input: CreatePurchase,
): Promise<{ request: PurchaseRequest; grant: AccessGrant | null }> {
  const settings = await requireSalesOpen(tx, channel)
  await lockBuyer(tx, userId)
  await closeExpiredRequests(tx)
  const openRequests = await tx.$count(
    purchaseRequests,
    and(
      eq(purchaseRequests.userId, userId),
      eq(purchaseRequests.productId, input.productId),
      eq(purchaseRequests.status, 'open'),
    ),
  )
  if (openRequests > 0) {
    throw refuse(409, 'request_already_open', 'There is an open request for this product')
  }

  const priced = await pricePurchase(tx, userId, input, settings, { lock: true })
  const now = new Date()
  const [saved] = await tx
    .insert(purchaseRequests)
    .values({
      userId,
      productId: input.productId,
      priceId: priced.offer.priceId,
      listAmount: priced.offer.amount,
      finalAmount: priced.finalAmount,
      createdAt: now,
      expiresAt: new Date(now.getTime() + settings.requestLifetimeDays * dayMs),
    })
    .returning({ id: purchaseRequests.id })
  if (!saved) throw new Error('The request was not saved')
  if (priced.promo) await reservePromo(tx, priced.promo, { id: saved.id, userId })

  const grant = priced.opensAccess ? await confirm(tx, saved.id, null) : null
  return { request: toOwn(await getRequest(tx, eq(purchaseRequests.id, saved.id))), grant }
}

/** The student's requests and how to pay. Shows nothing where sales are switched off. */
export async function listOwnRequests(
  db: Database,
  userId: string,
  channel: SalesChannel,
): Promise<OwnPurchases> {
  const settings = await readSalesSettings(db)
  if (!isSalesOpen(settings, channel)) {
    return { salesOpen: false, paymentInstructions: null, paymentContact: null, requests: [] }
  }
  await closeExpiredRequests(db)
  const rows = await selectRequests(db, eq(purchaseRequests.userId, userId))
  return {
    salesOpen: true,
    paymentInstructions: settings.paymentInstructions,
    paymentContact: settings.paymentContact,
    requests: rows.map(toOwn),
  }
}

export async function listRequests(
  db: Database,
  { status, userId, limit, offset }: PurchaseQuery,
): Promise<StaffPurchaseList> {
  await closeExpiredRequests(db)
  const rows = await selectRequests(
    db,
    and(
      status && eq(purchaseRequests.status, status),
      userId ? eq(purchaseRequests.userId, userId) : undefined,
    ),
  )
    .limit(limit + 1)
    .offset(offset)
  return { requests: rows.slice(0, limit).map(toStaff), hasMore: rows.length > limit }
}

/** Another student's request looks missing. */
export async function cancelRequest(db: Database, userId: string, id: string) {
  await closeExpiredRequests(db)
  const isOwn = and(eq(purchaseRequests.id, id), eq(purchaseRequests.userId, userId))
  await getRequest(db, isOwn)
  await db.transaction((tx) => closeRequest(tx, id, { status: 'cancelled' }))
}

/** The admin has seen the payment. Opens access once, however often it is confirmed. */
export async function confirmRequest(db: Database, adminId: string, id: string) {
  await closeExpiredRequests(db)
  const isThis = eq(purchaseRequests.id, id)
  return db.transaction(async (tx) => {
    const { request } = await getRequest(tx, isThis)
    await lockBuyer(tx, request.userId)
    const alreadyOpen = await accessPolicy.openModuleIds(tx, request.userId)
    const grant = await confirm(tx, id, adminId)
    // Throwing undoes the grant. An admin may have opened access while the request waited.
    if (grant.moduleIds.every((moduleId) => alreadyOpen.has(moduleId))) {
      throw refuse(409, 'access_already_open', 'The user already has every module of the product')
    }
    return { request: toStaff(await getRequest(tx, isThis)), grant }
  })
}

export async function rejectRequest(
  db: Database,
  adminId: string,
  id: string,
  reason: string,
): Promise<StaffPurchase> {
  await closeExpiredRequests(db)
  const isThis = eq(purchaseRequests.id, id)
  return db.transaction(async (tx) => {
    const { request } = await getRequest(tx, isThis)
    await closeRequest(tx, id, { status: 'rejected', decidedBy: adminId, decisionReason: reason })
    await writeAudit(tx, {
      actorId: adminId,
      action: 'purchase_request.rejected',
      entityType: 'purchase_request',
      entityId: id,
      reason,
      details: { userId: request.userId, productId: request.productId },
    })
    return toStaff(await getRequest(tx, isThis))
  })
}
