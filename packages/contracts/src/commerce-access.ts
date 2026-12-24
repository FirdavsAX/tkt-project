import { z } from 'zod'

export const accessErrorCodes = [
  'user_not_found',
  'product_not_found',
  'product_has_no_modules',
  'access_already_open',
  'grant_not_found',
  'grant_already_revoked',
] as const

export type AccessErrorCode = (typeof accessErrorCodes)[number]

/** Saved with the grant and in the audit log, so it is always required. */
const reasonSchema = z.string().trim().min(1).max(1000)

export const openModulesSchema = z.object({ moduleIds: z.array(z.uuid()) })

export type OpenModules = z.infer<typeof openModulesSchema>

export const accessGrantSchema = z.object({
  id: z.uuid(),
  userId: z.uuid(),
  productId: z.uuid(),
  productName: z.string(),
  /** The modules fixed when access was granted, not what the product contains now. */
  moduleIds: z.array(z.uuid()),
  source: z.enum(['manual_payment', 'promo_code', 'admin']),
  reason: z.string().nullable(),
  /** Null when a promo code opened access automatically. */
  grantedBy: z.uuid().nullable(),
  grantedAt: z.iso.datetime(),
  status: z.enum(['active', 'revoked']),
  revokedBy: z.uuid().nullable(),
  revokedAt: z.iso.datetime().nullable(),
  revokeReason: z.string().nullable(),
})

export type AccessGrant = z.infer<typeof accessGrantSchema>

export const accessGrantListSchema = z.object({ grants: z.array(accessGrantSchema) })

export const createGrantSchema = z.object({
  userId: z.uuid(),
  productId: z.uuid(),
  reason: reasonSchema,
})

export type CreateGrant = z.infer<typeof createGrantSchema>

export const revokeGrantSchema = z.object({ reason: reasonSchema })

export type RevokeGrant = z.infer<typeof revokeGrantSchema>
