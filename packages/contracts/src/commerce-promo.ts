import { z } from 'zod'

export const promoErrorCodes = [
  /** Unknown, switched off or not started. The answer does not say which. */
  'promo_not_valid',
  'promo_expired',
  'promo_not_for_product',
  'promo_used_up',
  /** This student has used the code as often as it allows. */
  'promo_user_limit',
  'promo_code_not_found',
  'promo_code_taken',
  'promo_dates_invalid',
  'promo_module_not_found',
] as const

export type PromoErrorCode = (typeof promoErrorCodes)[number]

/** Typed in any case, kept in upper case. */
export const promoCodeTextSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9_-]{2,40}$/)

const instantSchema = z.iso.datetime().nullable()
const limitSchema = z.int().min(1).max(1_000_000).nullable()

const editableFields = {
  discountPercent: z.int().min(1).max(100),
  /** Null means every module. Otherwise the code fits products that open only this module. */
  moduleId: z.uuid().nullable(),
  startsAt: instantSchema,
  expiresAt: instantSchema,
  /** Null means no limit. */
  totalLimit: limitSchema,
  perUserLimit: limitSchema,
}

export const promoCodeSchema = z.object({
  id: z.uuid(),
  code: z.string(),
  ...editableFields,
  isEnabled: z.boolean(),
  /** Uses that count towards the limit: reserved by an open request or used. */
  useCount: z.int(),
  createdAt: z.iso.datetime(),
})

export type PromoCode = z.infer<typeof promoCodeSchema>

export const promoCodeListSchema = z.object({ promoCodes: z.array(promoCodeSchema) })

export const createPromoCodeSchema = z.object({
  code: promoCodeTextSchema,
  discountPercent: editableFields.discountPercent,
  moduleId: editableFields.moduleId.default(null),
  startsAt: instantSchema.default(null),
  expiresAt: instantSchema.default(null),
  totalLimit: limitSchema.default(null),
  perUserLimit: limitSchema.default(null),
})

export type CreatePromoCode = z.infer<typeof createPromoCodeSchema>

/** Fields left out stay as they are. Requests already made keep their amounts. */
export const updatePromoCodeSchema = z
  .object({ ...editableFields, isEnabled: z.boolean() })
  .partial()
  .refine((change) => Object.keys(change).length > 0, 'Send at least one field')

export type UpdatePromoCode = z.infer<typeof updatePromoCodeSchema>

export const promoRedemptionSchema = z.object({
  id: z.uuid(),
  userId: z.uuid(),
  purchaseRequestId: z.uuid(),
  discountPercent: z.int(),
  status: z.enum(['reserved', 'used', 'returned']),
  settledAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
})

export type PromoRedemption = z.infer<typeof promoRedemptionSchema>

export const promoRedemptionListSchema = z.object({
  /** Newest first. */
  redemptions: z.array(promoRedemptionSchema),
  hasMore: z.boolean(),
})

export type PromoRedemptionList = z.infer<typeof promoRedemptionListSchema>
