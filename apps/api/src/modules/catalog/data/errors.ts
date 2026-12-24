import type { CatalogErrorCode } from '@exam-prep/contracts/catalog'
import { DrizzleQueryError } from 'drizzle-orm/errors'
import { AppError } from '../../../core/errors'

export const catalogError = (
  status: 403 | 409 | 422,
  code: CatalogErrorCode,
  message: string,
): AppError => new AppError(status, code, message)

/** Turns a broken unique rule into an answer the client understands. */
export async function rejectDuplicate<T>(
  query: PromiseLike<T>,
  code: CatalogErrorCode,
  message: string,
): Promise<T> {
  try {
    return await query
  } catch (error) {
    const cause = error instanceof DrizzleQueryError ? error.cause : undefined
    if ((cause as { code?: string } | undefined)?.code === '23505') {
      throw catalogError(409, code, message)
    }
    throw error
  }
}
