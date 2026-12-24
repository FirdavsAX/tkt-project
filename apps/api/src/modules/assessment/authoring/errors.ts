import type { AssessmentAuthoringErrorCode } from '@exam-prep/contracts/assessment-authoring'
import { AppError } from '../../../core/errors'

export const authoringError = (
  status: 409 | 422,
  code: AssessmentAuthoringErrorCode,
  message: string,
) => new AppError(status, code, message)
