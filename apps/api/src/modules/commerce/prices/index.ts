import type { Offer, Price, SalesErrorCode } from '@exam-prep/contracts/commerce-prices'
import type { ProductErrorCode } from '@exam-prep/contracts/commerce-products'
import { and, desc, eq, isNull } from 'drizzle-orm'
import type { Database } from '../../../core/database'
import { AppError } from '../../../core/errors'
import { schema } from '../../../db'
import { writeAudit } from '../../operations/audit'
import { moduleIdList } from '../products'

const { modules, prices, productModules, products } = schema

const toPrice = (row: typeof prices.$inferSelect): Price => ({
  ...row,
  createdAt: row.createdAt.toISOString(),
  endedAt: row.endedAt?.toISOString() ?? null,
})

/** Current and past prices of every product, newest first. */
export async function listPrices(db: Database): Promise<Price[]> {
  const rows = await db.select().from(prices).orderBy(desc(prices.createdAt), prices.id)
  return rows.map(toPrice)
}

/** Ends the current price and starts the new one. Requests already made keep their amounts. */
export async function setPrice(
  db: Database,
  adminId: string,
  productId: string,
  amount: number | null,
): Promise<Price | null> {
  return db.transaction(async (tx) => {
    // The lock makes two changes of one price wait for each other.
    const [product] = await tx
      .select({ id: products.id })
      .from(products)
      .where(eq(products.id, productId))
      .for('no key update')
    if (!product) {
      const code: ProductErrorCode = 'product_not_found'
      throw new AppError(404, code, 'No such product')
    }
    const isCurrent = and(eq(prices.productId, productId), isNull(prices.endedAt))
    const [current] = await tx.select().from(prices).where(isCurrent)
    if ((current?.amount ?? null) === amount) return current ? toPrice(current) : null

    const now = new Date()
    await tx.update(prices).set({ endedAt: now }).where(isCurrent)
    const [saved] =
      amount === null
        ? []
        : await tx
            .insert(prices)
            .values({ productId, amount, createdBy: adminId, createdAt: now })
            .returning()
    await writeAudit(tx, {
      actorId: adminId,
      action: 'price.changed',
      entityType: 'product',
      entityId: productId,
      reason: null,
      details: { from: current?.amount ?? null, to: amount },
    })
    return saved ? toPrice(saved) : null
  })
}

/** Active products with a price. The joins leave out everything that cannot be sold. */
const selectOffers = (db: Database, productId?: string) =>
  db
    .select({
      productId: products.id,
      name: products.name,
      description: products.description,
      moduleIds: moduleIdList,
      amount: prices.amount,
      priceId: prices.id,
    })
    .from(products)
    .innerJoin(prices, and(eq(prices.productId, products.id), isNull(prices.endedAt)))
    .innerJoin(productModules, eq(productModules.productId, products.id))
    .innerJoin(modules, eq(modules.id, productModules.moduleId))
    .where(and(eq(products.isActive, true), productId ? eq(products.id, productId) : undefined))
    .groupBy(products.id, prices.id)
    .orderBy(products.position, products.createdAt, products.id)

export async function listOffers(db: Database): Promise<Offer[]> {
  return (await selectOffers(db)).map(({ priceId: _, ...offer }) => offer)
}

export async function getOffer(db: Database, productId: string) {
  const [offer] = await selectOffers(db, productId)
  if (!offer) {
    const code: SalesErrorCode = 'not_for_sale'
    throw new AppError(409, code, 'The product is not for sale')
  }
  return offer
}
