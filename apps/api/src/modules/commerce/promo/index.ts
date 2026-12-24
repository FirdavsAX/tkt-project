import type {
  CreatePromoCode,
  PromoCode,
  PromoErrorCode,
  PromoRedemptionList,
  UpdatePromoCode,
} from '@exam-prep/contracts/commerce-promo'
import { and, desc, eq, inArray, ne, type SQL, sql } from 'drizzle-orm'
import type { Database } from '../../../core/database'
import { AppError } from '../../../core/errors'
import { schema } from '../../../db'
import { writeAudit } from '../../operations/audit'
import { promoRefusal } from '../domain/promo'

const { modules, promoCodes, promoRedemptions } = schema

const refuse = (status: 400 | 404 | 409, code: PromoErrorCode, message: string) =>
  new AppError(status, code, message)

/** Returned redemptions no longer count towards a limit. */
const counts = ne(promoRedemptions.status, 'returned')

async function selectPromoCodes(db: Database, where?: SQL): Promise<PromoCode[]> {
  const rows = await db
    .select({
      promo: promoCodes,
      useCount: sql<number>`(count(${promoRedemptions.id}) filter (where ${counts}))::int`,
    })
    .from(promoCodes)
    .leftJoin(promoRedemptions, eq(promoRedemptions.promoCodeId, promoCodes.id))
    .where(where)
    .groupBy(promoCodes.id)
    .orderBy(desc(promoCodes.createdAt), promoCodes.id)
  return rows.map(({ promo, useCount }) => ({
    id: promo.id,
    code: promo.code,
    discountPercent: promo.discountPercent,
    moduleId: promo.moduleId,
    startsAt: promo.startsAt?.toISOString() ?? null,
    expiresAt: promo.expiresAt?.toISOString() ?? null,
    totalLimit: promo.totalLimit,
    perUserLimit: promo.perUserLimit,
    isEnabled: promo.disabledAt === null,
    useCount,
    createdAt: promo.createdAt.toISOString(),
  }))
}

export const listPromoCodes = (db: Database) => selectPromoCodes(db)

async function getPromoCode(db: Database, id: string) {
  const [promo] = await selectPromoCodes(db, eq(promoCodes.id, id))
  if (!promo) throw refuse(404, 'promo_code_not_found', 'No such promo code')
  return promo
}

async function checkModule(tx: Database, moduleId: string | null | undefined) {
  if (moduleId && (await tx.$count(modules, eq(modules.id, moduleId))) === 0) {
    throw refuse(404, 'promo_module_not_found', 'No such module')
  }
}

function checkDates(startsAt: Date | null, expiresAt: Date | null) {
  if (startsAt && expiresAt && expiresAt <= startsAt) {
    throw refuse(400, 'promo_dates_invalid', 'The code would expire before it starts')
  }
}

const toDate = (value: string | null) => (value === null ? null : new Date(value))

export async function createPromoCode(
  tx: Database,
  adminId: string,
  input: CreatePromoCode,
): Promise<PromoCode> {
  const dates = { startsAt: toDate(input.startsAt), expiresAt: toDate(input.expiresAt) }
  checkDates(dates.startsAt, dates.expiresAt)
  await checkModule(tx, input.moduleId)
  const [saved] = await tx
    .insert(promoCodes)
    .values({ ...input, ...dates, createdBy: adminId })
    .onConflictDoNothing({ target: promoCodes.code })
    .returning({ id: promoCodes.id })
  if (!saved) throw refuse(409, 'promo_code_taken', 'This code already exists')
  await writeAudit(tx, {
    actorId: adminId,
    action: 'promo_code.created',
    entityType: 'promo_code',
    entityId: saved.id,
    reason: null,
    details: input,
  })
  return getPromoCode(tx, saved.id)
}

/** Changes what later requests get. Amounts already saved with a request stay. */
export async function updatePromoCode(
  db: Database,
  adminId: string,
  id: string,
  change: UpdatePromoCode,
): Promise<PromoCode> {
  const { isEnabled, startsAt, expiresAt, ...values } = change
  return db.transaction(async (tx) => {
    const [current] = await tx
      .select()
      .from(promoCodes)
      .where(eq(promoCodes.id, id))
      .for('no key update')
    if (!current) throw refuse(404, 'promo_code_not_found', 'No such promo code')
    const dates = {
      startsAt: startsAt === undefined ? current.startsAt : toDate(startsAt),
      expiresAt: expiresAt === undefined ? current.expiresAt : toDate(expiresAt),
    }
    checkDates(dates.startsAt, dates.expiresAt)
    await checkModule(tx, values.moduleId)
    await tx
      .update(promoCodes)
      .set({
        ...values,
        ...dates,
        ...(isEnabled !== undefined && {
          disabledAt: isEnabled ? null : (current.disabledAt ?? new Date()),
        }),
      })
      .where(eq(promoCodes.id, id))
    await writeAudit(tx, {
      actorId: adminId,
      action: 'promo_code.updated',
      entityType: 'promo_code',
      entityId: id,
      reason: null,
      details: change,
    })
    return getPromoCode(tx, id)
  })
}

/** Every use of the code, returned ones included. */
export async function listRedemptions(
  db: Database,
  promoCodeId: string,
  { limit, offset }: { limit: number; offset: number },
): Promise<PromoRedemptionList> {
  await getPromoCode(db, promoCodeId)
  const rows = await db
    .select()
    .from(promoRedemptions)
    .where(eq(promoRedemptions.promoCodeId, promoCodeId))
    .orderBy(desc(promoRedemptions.createdAt), promoRedemptions.id)
    .limit(limit + 1)
    .offset(offset)
  return {
    redemptions: rows.slice(0, limit).map(({ promoCodeId: _, ...row }) => ({
      ...row,
      settledAt: row.settledAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
    })),
    hasMore: rows.length > limit,
  }
}

/**
 * Finds a code the student may use for these modules, or refuses. With `lock` the code's row stays
 * locked until the transaction ends, so nobody else can take the last use before it is reserved.
 */
export async function findUsablePromo(
  db: Database,
  code: string,
  { userId, moduleIds, lock }: { userId: string; moduleIds: string[]; lock: boolean },
) {
  const query = db.select().from(promoCodes).where(eq(promoCodes.code, code))
  const [promo] = await (lock ? query.for('no key update') : query)
  if (!promo) throw refuse(409, 'promo_not_valid', 'The promo code cannot be used')

  // A separate query on purpose: it sees what others saved while this one waited for the lock.
  const [uses] = await db
    .select({
      total: sql<number>`count(*)::int`,
      byUser: sql<number>`(count(*) filter (where ${eq(promoRedemptions.userId, userId)}))::int`,
    })
    .from(promoRedemptions)
    .where(and(eq(promoRedemptions.promoCodeId, promo.id), counts))
  if (!uses) throw new Error('The uses were not counted')

  const refusal = promoRefusal(promo, { moduleIds, now: new Date(), uses })
  if (refusal) throw refuse(409, refusal, 'The promo code cannot be used')
  return { id: promo.id, discountPercent: promo.discountPercent }
}

/** Call it in the transaction that locked the code with `findUsablePromo`. */
export async function reservePromo(
  tx: Database,
  promo: { id: string; discountPercent: number },
  request: { id: string; userId: string },
) {
  await tx.insert(promoRedemptions).values({
    promoCodeId: promo.id,
    discountPercent: promo.discountPercent,
    userId: request.userId,
    purchaseRequestId: request.id,
  })
}

/** Ends the reservations of closed requests: used for good, or given back. */
export async function settlePromos(
  tx: Database,
  requestIds: string[],
  status: 'used' | 'returned',
) {
  if (requestIds.length === 0) return
  await tx
    .update(promoRedemptions)
    .set({ status, settledAt: new Date() })
    .where(
      and(
        inArray(promoRedemptions.purchaseRequestId, requestIds),
        eq(promoRedemptions.status, 'reserved'),
      ),
    )
}
