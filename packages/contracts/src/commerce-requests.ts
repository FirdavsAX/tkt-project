import { z } from 'zod'
import { amountSchema } from './commerce-prices'
import { promoCodeTextSchema } from './commerce-promo'

/** Creating one can also fail with the codes of `commerce-prices` and `commerce-promo`. */
export const purchaseErrorCodes = [
  'request_not_found',
  /** The student already has an open request for this product. */
  'request_already_open',
  /** The request was already confirmed, rejected, cancelled or expired. */
  'request_closed',
  'access_already_open',
  'user_not_found',
] as const

export type PurchaseErrorCode = (typeof purchaseErrorCodes)[number]

export const purchaseStatusSchema = z.enum([
  'open',
  'confirmed',
  'rejected',
  'cancelled',
  'expired',
])

export type PurchaseStatus = z.infer<typeof purchaseStatusSchema>

export const createPurchaseSchema = z.object({
  productId: z.uuid(),
  promoCode: promoCodeTextSchema.nullable().default(null),
})

export type CreatePurchase = z.infer<typeof createPurchaseSchema>

/** What a request would cost now. Nothing is reserved. */
export const quoteSchema = z.object({
  listAmount: amountSchema,
  discountPercent: z.int().nullable(),
  finalAmount: amountSchema,
  /** Whether sending the request opens access at once, without an admin. */
  opensAccess: z.boolean(),
})

export type Quote = z.infer<typeof quoteSchema>

/** The amounts were fixed when the request was made. */
export const purchaseRequestSchema = z.object({
  id: z.uuid(),
  productId: z.uuid(),
  productName: z.string(),
  listAmount: amountSchema,
  finalAmount: amountSchema,
  promoCode: z.string().nullable(),
  discountPercent: z.int().nullable(),
  status: purchaseStatusSchema,
  /** Why an admin rejected it. */
  decisionReason: z.string().nullable(),
  expiresAt: z.iso.datetime(),
  closedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
})

export type PurchaseRequest = z.infer<typeof purchaseRequestSchema>

export const ownPurchasesSchema = z.object({
  /** When false, everything below is empty. */
  salesOpen: z.boolean(),
  paymentInstructions: z.string().nullable(),
  paymentContact: z.string().nullable(),
  /** Newest first. */
  requests: z.array(purchaseRequestSchema),
})

export type OwnPurchases = z.infer<typeof ownPurchasesSchema>

export const staffPurchaseSchema = purchaseRequestSchema.extend({
  userId: z.uuid(),
  userName: z.string().nullable(),
  /** Null when the student or the system closed it. */
  decidedBy: z.uuid().nullable(),
})

export type StaffPurchase = z.infer<typeof staffPurchaseSchema>

export const purchaseQuerySchema = z.object({
  status: purchaseStatusSchema.optional(),
  userId: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
})

export type PurchaseQuery = z.infer<typeof purchaseQuerySchema>

export const staffPurchaseListSchema = z.object({
  /** Newest first. */
  requests: z.array(staffPurchaseSchema),
  hasMore: z.boolean(),
})

export type StaffPurchaseList = z.infer<typeof staffPurchaseListSchema>

export const rejectPurchaseSchema = z.object({
  /** The student sees it. */
  reason: z.string().trim().min(1).max(1000),
})
