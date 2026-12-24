import { z } from 'zod'

/** Every failed request returns this shape. Clients translate `code`, never `message`. */
export const errorResponseSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
  }),
})

export type ErrorResponse = z.infer<typeof errorResponseSchema>

/** Codes any endpoint can return. Modules add their own next to their contracts. */
export const commonErrorCodes = [
  'invalid_request',
  'unauthenticated',
  'forbidden',
  'access_required',
  'not_found',
  'idempotency_key_required',
  'idempotency_key_reused',
  'rate_limited',
  'request_failed',
  'internal_error',
] as const

export type CommonErrorCode = (typeof commonErrorCodes)[number]

/**
 * For requests that must not run twice. The client creates one key per user action and sends the
 * same key when it retries.
 */
export const idempotencyHeadersSchema = z.object({
  'idempotency-key': z.string().min(1).max(200),
})

export const healthResponseSchema = z.object({
  status: z.literal('ok'),
})

export type HealthResponse = z.infer<typeof healthResponseSchema>
