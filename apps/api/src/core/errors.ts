import type { CommonErrorCode } from '@exam-prep/contracts/common'

type ErrorStatus = 400 | 401 | 403 | 404 | 409 | 410 | 422 | 429

/** Throw it anywhere in a request. The client receives `code` and `message` in the shared shape. */
export class AppError extends Error {
  override name = 'AppError'

  constructor(
    readonly status: ErrorStatus,
    /** Clients translate it. Module codes are declared next to the module's contracts. */
    readonly code: CommonErrorCode | (string & {}),
    message: string,
  ) {
    super(message)
  }
}

export const unauthenticated = () => new AppError(401, 'unauthenticated', 'Sign in first')
export const forbidden = () => new AppError(403, 'forbidden', 'Not allowed')
export const accessRequired = () =>
  new AppError(403, 'access_required', 'This module is not open for the user')
export const notFound = () => new AppError(404, 'not_found', 'Not found')
export const rateLimited = () => new AppError(429, 'rate_limited', 'Too many requests')
