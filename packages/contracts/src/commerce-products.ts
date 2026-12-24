import { z } from 'zod'

export const productErrorCodes = ['product_not_found', 'module_not_found'] as const

export type ProductErrorCode = (typeof productErrorCodes)[number]

const nameSchema = z.string().trim().min(1).max(200)
const descriptionSchema = z.string().trim().min(1).max(2000).nullable()
const positionSchema = z.int().min(0).max(10_000)
/** The modules a new grant of the product opens. */
const moduleIdsSchema = z
  .array(z.uuid())
  .min(1)
  .max(100)
  .refine((ids) => new Set(ids).size === ids.length, 'Modules must not repeat')

export const productSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  description: z.string().nullable(),
  /** Whether the product may be offered for sale. An admin can grant an inactive one too. */
  isActive: z.boolean(),
  position: z.int(),
  moduleIds: z.array(z.uuid()),
})

export type Product = z.infer<typeof productSchema>

export const productListSchema = z.object({ products: z.array(productSchema) })

export const createProductSchema = z.object({
  name: nameSchema,
  description: descriptionSchema.default(null),
  isActive: z.boolean().default(false),
  position: positionSchema.default(0),
  moduleIds: moduleIdsSchema,
})

export type CreateProduct = z.infer<typeof createProductSchema>

/** Fields left out stay as they are. `moduleIds` replaces the whole list. */
export const updateProductSchema = z
  .object({
    name: nameSchema,
    description: descriptionSchema,
    isActive: z.boolean(),
    position: positionSchema,
    moduleIds: moduleIdsSchema,
  })
  .partial()
  .refine((change) => Object.keys(change).length > 0, 'Send at least one field')

export type UpdateProduct = z.infer<typeof updateProductSchema>
