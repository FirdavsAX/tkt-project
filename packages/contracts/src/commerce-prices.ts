import { z } from 'zod'

export const salesErrorCodes = [
  /** Sales are switched off where the student is. The web may still sell. */
  'sales_closed',
  /** The product is inactive, has no price or does not exist. */
  'not_for_sale',
] as const

export type SalesErrorCode = (typeof salesErrorCodes)[number]

/** Where the student sees a sales screen. Sales in the Mini App have their own switch. */
export const salesChannelSchema = z.enum(['web', 'mini_app'])

export type SalesChannel = z.infer<typeof salesChannelSchema>

export const salesQuerySchema = z.object({ channel: salesChannelSchema })

/** Whole so'm. */
export const amountSchema = z.int().min(0)

export const priceSchema = z.object({
  id: z.uuid(),
  productId: z.uuid(),
  amount: amountSchema,
  createdBy: z.uuid().nullable(),
  createdAt: z.iso.datetime(),
  /** Null for the current price. */
  endedAt: z.iso.datetime().nullable(),
})

export type Price = z.infer<typeof priceSchema>

export const priceListSchema = z.object({ prices: z.array(priceSchema) })

export const setPriceSchema = z.object({
  /** Null takes the product off sale. */
  amount: z.int().min(1).max(1_000_000_000).nullable(),
})

export const currentPriceSchema = z.object({ price: priceSchema.nullable() })

export const offerSchema = z.object({
  productId: z.uuid(),
  name: z.string(),
  description: z.string().nullable(),
  moduleIds: z.array(z.uuid()),
  amount: amountSchema,
})

export type Offer = z.infer<typeof offerSchema>

export const offerListSchema = z.object({
  /** When false, show closed modules without a price or a way to pay. */
  salesOpen: z.boolean(),
  offers: z.array(offerSchema),
})

export type OfferList = z.infer<typeof offerListSchema>

const textSchema = z.string().trim().min(1)

export const salesSettingsSchema = z.object({
  miniAppSalesEnabled: z.boolean(),
  /** Whether a 100% promo code opens access without an admin. */
  freeCodeOpensAccess: z.boolean(),
  /** Days until an unpaid request closes. Applies to new requests. */
  requestLifetimeDays: z.int().min(1).max(90),
  /** How to pay, as the admin wrote it. */
  paymentInstructions: textSchema.max(4000).nullable(),
  /** Where the student sends the receipt. */
  paymentContact: textSchema.max(200).nullable(),
})

export type SalesSettings = z.infer<typeof salesSettingsSchema>
