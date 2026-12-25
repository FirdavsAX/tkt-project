import type { CommonErrorCode, ErrorResponse } from '@exam-prep/contracts/common'
import { captureException } from '@sentry/cloudflare'
import { DrizzleQueryError } from 'drizzle-orm/errors'
import type { Context } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { AppError } from './errors'

const body = (code: CommonErrorCode | (string & {}), message: string): ErrorResponse => ({
  error: { code, message },
})

/**
 * Logs the error and reports it to the owner. Leaves out query parameters and the database's
 * `detail`: both repeat personal data and secrets.
 */
export function logError(message: string, error: unknown) {
  if (error instanceof DrizzleQueryError) {
    const { code, constraint } = (error.cause ?? {}) as { code?: string; constraint?: string }
    console.error(message, { query: error.query, code, constraint, reason: error.cause?.message })
  } else {
    console.error(message, error)
  }
  captureException(error)
}

export function handleError(error: Error, c: Context) {
  if (error instanceof AppError) {
    // Every configured limit uses a one-minute window.
    if (error.status === 429) c.header('Retry-After', '60')
    return c.json(body(error.code, error.message), error.status)
  }
  if (error instanceof HTTPException) {
    // Hono throws these itself, for example when the body is not valid JSON.
    const code = error.status === 400 ? 'invalid_request' : 'request_failed'
    return c.json(body(code, error.message), error.status)
  }
  logError('Request failed:', error)
  return c.json(body('internal_error', 'Internal error'), 500)
}

export const handleNotFound = (c: Context) => c.json(body('not_found', 'Not found'), 404)
