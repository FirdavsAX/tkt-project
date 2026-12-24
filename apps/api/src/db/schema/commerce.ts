import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { modules } from './catalog'
import { createdAt, id, instant, position, updatedAt } from './columns'
import { userRef } from './identity'

export const purchaseRequestStatus = pgEnum('purchase_request_status', [
  'open',
  'confirmed',
  'rejected',
  'cancelled',
  'expired',
])
export const promoRedemptionStatus = pgEnum('promo_redemption_status', [
  'reserved',
  'used',
  'returned',
])
export const accessGrantStatus = pgEnum('access_grant_status', ['active', 'revoked'])
export const accessGrantSource = pgEnum('access_grant_source', [
  'manual_payment',
  'promo_code',
  'admin',
])

export const products = pgTable('products', {
  id: id(),
  name: text().notNull(),
  description: text(),
  isActive: boolean().notNull().default(false),
  position: position(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
})

/** What a new purchase opens. Existing grants keep their own list in `grant_modules`. */
export const productModules = pgTable(
  'product_modules',
  {
    productId: uuid()
      .notNull()
      .references(() => products.id),
    moduleId: uuid()
      .notNull()
      .references(() => modules.id),
  },
  (t) => [primaryKey({ columns: [t.productId, t.moduleId] }), index().on(t.moduleId)],
)

/** Whole so'm. A new price ends the current one, so the history stays. */
export const prices = pgTable(
  'prices',
  {
    id: id(),
    productId: uuid()
      .notNull()
      .references(() => products.id),
    amount: integer().notNull(),
    createdBy: userRef(),
    createdAt: createdAt(),
    endedAt: instant(),
  },
  (t) => [
    unique().on(t.id, t.productId),
    uniqueIndex('prices_one_current').on(t.productId).where(sql`${t.endedAt} is null`),
    check('prices_amount_check', sql`${t.amount} > 0`),
  ],
)

export const purchaseRequests = pgTable(
  'purchase_requests',
  {
    id: id(),
    userId: userRef().notNull(),
    productId: uuid()
      .notNull()
      .references(() => products.id),
    priceId: uuid().notNull(),
    /** Amounts are fixed when the request is made. */
    listAmount: integer().notNull(),
    finalAmount: integer().notNull(),
    status: purchaseRequestStatus().notNull().default('open'),
    expiresAt: instant().notNull(),
    /** Empty when the system closed the request. */
    decidedBy: userRef(),
    decisionReason: text(),
    closedAt: instant(),
    createdAt: createdAt(),
  },
  (t) => [
    unique().on(t.id, t.userId),
    unique().on(t.id, t.userId, t.productId),
    foreignKey({
      name: 'purchase_requests_price_fk',
      columns: [t.priceId, t.productId],
      foreignColumns: [prices.id, prices.productId],
    }),
    uniqueIndex('purchase_requests_one_open')
      .on(t.userId, t.productId)
      .where(sql`${t.status} = 'open'`),
    index().on(t.status, t.createdAt),
    check('purchase_requests_amount_check', sql`${t.finalAmount} between 0 and ${t.listAmount}`),
    check('purchase_requests_closed_check', sql`(${t.status} = 'open') = (${t.closedAt} is null)`),
  ],
)

/** Limits are checked by counting redemptions while the promo code row is locked. */
export const promoCodes = pgTable(
  'promo_codes',
  {
    id: id(),
    /** Stored in upper case, so students can type it in any case. */
    code: text().notNull().unique(),
    discountPercent: integer().notNull(),
    /** Empty means every module. */
    moduleId: uuid().references(() => modules.id),
    startsAt: instant(),
    expiresAt: instant(),
    totalLimit: integer(),
    perUserLimit: integer(),
    disabledAt: instant(),
    createdBy: userRef(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('promo_codes_code_check', sql`${t.code} <> '' and ${t.code} = upper(${t.code})`),
    check('promo_codes_discount_check', sql`${t.discountPercent} between 1 and 100`),
    check('promo_codes_limit_check', sql`${t.totalLimit} > 0 and ${t.perUserLimit} > 0`),
    check('promo_codes_dates_check', sql`${t.expiresAt} > ${t.startsAt}`),
  ],
)

/** The unique request allows one code per purchase and stops a repeated reservation. */
export const promoRedemptions = pgTable(
  'promo_redemptions',
  {
    id: id(),
    promoCodeId: uuid()
      .notNull()
      .references(() => promoCodes.id),
    userId: userRef().notNull(),
    purchaseRequestId: uuid().notNull().unique(),
    discountPercent: integer().notNull(),
    status: promoRedemptionStatus().notNull().default('reserved'),
    settledAt: instant(),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      name: 'promo_redemptions_request_fk',
      columns: [t.purchaseRequestId, t.userId],
      foreignColumns: [purchaseRequests.id, purchaseRequests.userId],
    }),
    index().on(t.promoCodeId, t.userId),
    check('promo_redemptions_discount_check', sql`${t.discountPercent} between 1 and 100`),
    check(
      'promo_redemptions_settled_check',
      sql`(${t.status} = 'reserved') = (${t.settledAt} is null)`,
    ),
  ],
)

/** The only allowed change is a revocation. The unique request allows one grant per purchase. */
export const accessGrants = pgTable(
  'access_grants',
  {
    id: id(),
    userId: userRef().notNull(),
    productId: uuid()
      .notNull()
      .references(() => products.id),
    purchaseRequestId: uuid().unique(),
    source: accessGrantSource().notNull(),
    reason: text(),
    /** Empty when a promo code opened access automatically. */
    grantedBy: userRef(),
    grantedAt: instant().notNull().defaultNow(),
    status: accessGrantStatus().notNull().default('active'),
    revokedBy: userRef(),
    revokedAt: instant(),
    revokeReason: text(),
  },
  (t) => [
    foreignKey({
      name: 'access_grants_request_fk',
      columns: [t.purchaseRequestId, t.userId, t.productId],
      foreignColumns: [purchaseRequests.id, purchaseRequests.userId, purchaseRequests.productId],
    }),
    index().on(t.userId, t.status),
    check(
      'access_grants_source_check',
      sql`case when ${t.source} = 'admin' then num_nulls(${t.grantedBy}, ${t.reason}) = 0 else ${t.purchaseRequestId} is not null end`,
    ),
    check(
      'access_grants_revoked_check',
      sql`num_nonnulls(${t.revokedBy}, ${t.revokedAt}, ${t.revokeReason}) = case when ${t.status} = 'revoked' then 3 else 0 end`,
    ),
  ],
)

/** The modules opened at grant time. Access is checked here, not against the product. */
export const grantModules = pgTable(
  'grant_modules',
  {
    grantId: uuid()
      .notNull()
      .references(() => accessGrants.id),
    moduleId: uuid()
      .notNull()
      .references(() => modules.id),
  },
  (t) => [primaryKey({ columns: [t.grantId, t.moduleId] }), index().on(t.moduleId)],
)
