import type { FlashcardErrorCode } from '@exam-prep/contracts/learning-flashcards'
import { AppError } from '../../../core/errors'

export const flashcardError = (status: 409 | 422, code: FlashcardErrorCode, message: string) =>
  new AppError(status, code, message)
