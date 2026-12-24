import type { QuestionBankErrorCode } from '@exam-prep/contracts/question-bank'
import { AppError } from '../../../core/errors'

/** The request names something that does not exist or does not fit. */
export const unfit = (code: QuestionBankErrorCode, message: string) =>
  new AppError(422, code, message)

/** The question is in a state that does not allow the change. */
export const conflict = (code: QuestionBankErrorCode, message: string) =>
  new AppError(409, code, message)
