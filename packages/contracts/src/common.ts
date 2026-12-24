import { z } from 'zod'

/** Every failed request returns this shape. Clients translate `code`, never `message`. */
export const errorResponseSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
  }),
})

export type ErrorResponse = z.infer<typeof errorResponseSchema>

export const healthResponseSchema = z.object({
  status: z.literal('ok'),
})

export type HealthResponse = z.infer<typeof healthResponseSchema>
