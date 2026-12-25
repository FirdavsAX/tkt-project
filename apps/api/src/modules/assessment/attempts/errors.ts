import type { AttemptErrorCode } from '@exam-prep/contracts/assessment-attempts'
import { AppError } from '../../../core/errors'

export const attemptError = (status: 409 | 422, code: AttemptErrorCode, message: string) =>
  new AppError(status, code, message)
